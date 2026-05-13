#!/usr/bin/env python3
"""Backfill KR/JA/ZH ingredient_aliases for canonicals missing translations (B006).

Why this exists
---------------
158 supplements_catalog canonicals exist in the live DB. The KR/JP/CN
translation batch from a prior session topped out at the Gemini free-tier
daily quota (20 req/day on this key) with ~48 canonicals still missing
all three of ko / ja / zh. This script closes the gap when quota is
available again — one Gemini call covers all 48 canonicals at once, well
within the 20-req daily budget.

Reads:
    SUPABASE_URL                 — PostgREST base
    SUPABASE_SERVICE_ROLE_KEY    — needed because alias inserts bypass RLS
    GEMINI_API_KEY               — google generativelanguage v1beta

Idempotency:
    ingredient_aliases.UNIQUE(canonical_ingredient_id, language_code, alias_text).
    POST uses Prefer: resolution=ignore-duplicates so re-running this script
    is safe.

Usage:
    python3 scripts/translate-missing-aliases.py [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from typing import Any


def _supabase_get(base: str, key: str, path: str) -> Any:
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }
    req = urllib.request.Request(f"{base}{path}", headers=headers)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def _supabase_post_aliases(base: str, key: str, rows: list[dict[str, Any]]) -> int:
    """Bulk-insert alias rows. Returns count actually inserted (Content-Range).

    Uses Prefer: resolution=ignore-duplicates so the UNIQUE constraint
    silently skips rows that already exist instead of raising 409.
    """
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=ignore-duplicates,return=representation,count=exact",
    }
    body = json.dumps(rows).encode("utf-8")
    req = urllib.request.Request(
        f"{base}/rest/v1/ingredient_aliases",
        data=body,
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        rng = r.headers.get("Content-Range", "")
        body_text = r.read().decode("utf-8", errors="replace")
    try:
        returned = json.loads(body_text)
        return len(returned)
    except json.JSONDecodeError:
        # Fall back to Content-Range parse.
        if "/" in rng:
            try:
                return int(rng.split("/", 1)[1])
            except ValueError:
                return -1
        return -1


def _find_missing(base: str, key: str) -> list[dict[str, Any]]:
    """Pull canonicals that lack at least one of ko/ja/zh aliases."""
    canons: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = _supabase_get(base, key, f"/rest/v1/supplements_catalog?select=id,name&limit=200&offset={offset}")
        canons.extend(page)
        if len(page) < 200:
            break
        offset += 200

    aliases: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = _supabase_get(base, key, f"/rest/v1/ingredient_aliases?select=canonical_ingredient_id,language_code&limit=1000&offset={offset}")
        aliases.extend(page)
        if len(page) < 1000:
            break
        offset += 1000

    have: dict[str, set[str]] = defaultdict(set)
    for a in aliases:
        have[a["canonical_ingredient_id"]].add(a["language_code"])

    out: list[dict[str, Any]] = []
    for c in canons:
        cid, name = c["id"], c["name"]
        missing_langs = [lang for lang in ("ko", "ja", "zh") if lang not in have[cid]]
        if missing_langs:
            out.append({"id": cid, "name": name, "missing": missing_langs})
    return out


PROMPT_HEADER = (
    "You are a supplement ingredient translator for a multilingual product. "
    "For each English canonical ingredient name in the JSON array below, "
    "provide the most common Korean (ko), Japanese (ja), and Simplified "
    "Chinese (zh) consumer-facing names that would appear on a supplement "
    "label or in a search query.\n\n"
    "Rules:\n"
    "- Use the consumer-facing name, not a chemistry IUPAC name.\n"
    "- For ko/zh use the local script (Hangul / Simplified Han); for ja "
    "use Katakana for transliterations and Kanji where culturally standard.\n"
    "- If the ingredient is a brand-style coating polymer or excipient with "
    "no consumer Korean name (e.g. HPMC), return the English acronym for "
    "ko but Katakana / Pinyin-style for ja / zh respectively.\n"
    "- Return ONLY a JSON array, no commentary, in the EXACT shape:\n"
    "  [{\"name\":\"<input name>\",\"ko\":\"...\",\"ja\":\"...\",\"zh\":\"...\"}, ...]\n"
    "- Preserve `name` exactly as given.\n\n"
    "Input:\n"
)


def _gemini_translate(api_key: str, names: list[str]) -> list[dict[str, str]]:
    body = json.dumps({
        "contents": [{
            "parts": [{
                "text": PROMPT_HEADER + json.dumps(names, ensure_ascii=False),
            }],
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.2,
        },
    }).encode("utf-8")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    req = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json"}, method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        resp = json.loads(r.read())
    text = (
        resp.get("candidates", [{}])[0]
        .get("content", {})
        .get("parts", [{}])[0]
        .get("text", "")
    )
    return json.loads(text)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true",
                        help="Print what would be inserted without calling Supabase POST")
    args = parser.parse_args()

    # Force UTF-8 stdout so the script doesn't crash printing Japanese
    # katakana / Chinese on Windows cp949 consoles (KR locale default).
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass

    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    sb_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    gem_key = os.environ.get("GEMINI_API_KEY", "")
    if not (base and sb_key and gem_key):
        print("error: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY all required",
              file=sys.stderr)
        return 1

    print("scanning canonicals for missing ko/ja/zh aliases...")
    missing = _find_missing(base, sb_key)
    if not missing:
        print("nothing missing. exit.")
        return 0

    names = [m["name"] for m in missing]
    print(f"  {len(names)} canonicals need translation")
    print(f"  preview: {names[:10]}{' ...' if len(names) > 10 else ''}")

    print("\ncalling Gemini (1 batched call)...")
    try:
        translated = _gemini_translate(gem_key, names)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        print(f"Gemini HTTP {e.code}: {body[:500]}", file=sys.stderr)
        return 1
    if not isinstance(translated, list):
        print(f"unexpected Gemini response shape: {type(translated)}", file=sys.stderr)
        return 1
    print(f"  Gemini returned {len(translated)} rows")

    by_name = {row["name"]: row for row in translated if isinstance(row, dict) and "name" in row}
    rows_to_insert: list[dict[str, Any]] = []
    for m in missing:
        t = by_name.get(m["name"])
        if not t:
            print(f"  WARN: Gemini missing {m['name']!r} — skipping")
            continue
        for lang in m["missing"]:
            text = (t.get(lang) or "").strip()
            if not text:
                continue
            rows_to_insert.append({
                "canonical_ingredient_id": m["id"],
                "language_code": lang,
                "alias_text": text,
                "source": "curated",
            })

    print(f"\nrows to insert: {len(rows_to_insert)}")
    print("  sample:", rows_to_insert[:3])

    if args.dry_run:
        print("\n[dry-run] not inserting.")
        return 0

    print("\ninserting...")
    inserted = _supabase_post_aliases(base, sb_key, rows_to_insert)
    print(f"  Supabase inserted {inserted} rows (duplicates ignored).")

    # Re-check the gap.
    print("\nre-scanning gap after insert...")
    after = _find_missing(base, sb_key)
    print(f"  canonicals still missing at least one lang: {len(after)}")
    if after:
        for m in after[:10]:
            print(f"    - {m['name']} (missing {m['missing']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
