#!/usr/bin/env python3
"""Build a pharmacist review packet from the four per-source rule files (B005).

The packet (`docs/product/rules-review-packet.md`) is the deliverable that
goes to the reviewer. For each of the 20 nutrients currently covered, it
shows the four sources side by side (KDCA / NIH / CNS / MHLW), the
adult/teen/senior/pregnant per-life-stage values where they differ, and
the upper-limit row, then a checkbox marking sheet at the end.

The script is a generator so the packet stays in sync when rule files
change — re-run after any edit to `1.0.0-{kdca,nih,cns,mhlw}.json`.

Usage:
    python3 scripts/build-rules-review-packet.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES_DIR = ROOT / "backend-api" / "app" / "analysis" / "rules"
OUT = ROOT / "docs" / "product" / "rules-review-packet.md"

SOURCES = ("kdca", "nih", "cns", "mhlw")
SOURCE_FULL = {
    "kdca": "Korea Disease Control and Prevention Agency (KDRI 2020)",
    "nih":  "US NIH Office of Dietary Supplements",
    "cns":  "Chinese Nutrition Society (DRIs)",
    "mhlw": "Japanese Ministry of Health, Labour and Welfare (DRIs)",
}
LIFE_STAGES = ("child", "teen", "adult", "senior", "pregnant", "lactating")


def _load() -> dict[str, dict]:
    return {s: json.loads((RULES_DIR / f"1.0.0-{s}.json").read_text(encoding="utf-8"))
            for s in SOURCES}


def _by_key(file: dict) -> dict[str, dict]:
    return {n["canonical_key"]: n for n in file["nutrients"]}


def _fmt_value(v) -> str:
    if v is None:
        return "—"
    if isinstance(v, (int, float)):
        return f"{v:g}"
    return str(v)


def _life_stage_value(rule: dict | None, stage: str, key: str) -> str:
    """Pull rule[key].per_life_stage[stage], falling back to top-level value."""
    if not rule:
        return "—"
    block = rule.get(key)
    if not block:
        return "—"
    pls = block.get("per_life_stage") or {}
    if stage in pls:
        return _fmt_value(pls[stage])
    # If only the adult default exists, only show it on the adult row.
    if stage == "adult":
        return _fmt_value(block.get("value"))
    return "—"


def _interactions(rules: dict[str, dict | None]) -> str:
    """Collect distinct interaction tuples across the four sources."""
    seen: set[str] = set()
    for r in rules.values():
        if not r:
            continue
        for it in r.get("interactions", []):
            tag = f"{it.get('with', '?')}::{it.get('kind', '?')}::{it.get('severity', '?')}"
            seen.add(tag)
    if not seen:
        return "_(none recorded across all 4 sources)_"
    return ", ".join(sorted(seen))


def render(loaded: dict[str, dict]) -> str:
    by_source: dict[str, dict[str, dict]] = {s: _by_key(f) for s, f in loaded.items()}
    all_keys = sorted({k for d in by_source.values() for k in d})

    lines: list[str] = []
    lines.append("# Pharmacist / clinical-nutritionist review packet (B005)")
    lines.append("")
    lines.append("> **All four reference files are currently `status: provisional_bootstrap`.** "
                 "They drive the deterministic supplement-stack analyzer (Stage 4) and ship inside the app, "
                 "but no rule may be promoted to `stable` until a credentialed reviewer signs the marking sheet at "
                 "the bottom of this document and that signature is captured in the per-rule audit metadata.")
    lines.append("")
    lines.append("## What you are reviewing")
    lines.append("")
    lines.append(f"- **{len(all_keys)} nutrients** × **4 reference sources** (KDCA / NIH / CNS / MHLW).")
    lines.append("- Per-life-stage **Reference Intake (RI)** values: child / teen / adult / senior / pregnant / lactating.")
    lines.append("- Per-life-stage **Upper Limit (UL)** values; UL of `—` means no UL is established for that life stage in that source — the analyzer will NOT raise `ABOVE_UPPER_LIMIT` for that stage. Confirm that's the intended behavior.")
    lines.append("- Recorded **interactions** (drugs, other nutrients, conditions) across the four sources.")
    lines.append("")
    lines.append("## How to mark up")
    lines.append("")
    lines.append("For each (nutrient, source) cell in the marking sheet at the end:")
    lines.append("")
    lines.append("- ✅ **APPROVED** — value is current and correct vs the cited reference document.")
    lines.append("- ✏️ **EDIT** — note the corrected value + life stage + UL/RI in the comment column.")
    lines.append("- 🔍 **VERIFY** — value looks plausible but a primary-source check is required before approval.")
    lines.append("- ❌ **REJECT** — value is wrong or unsafe; comment with the reason and a replacement.")
    lines.append("")
    lines.append("Once every cell in a column is APPROVED (or EDITED + re-confirmed), promote that source's rule "
                 "file from `status: provisional_bootstrap` to `status: stable` in the file's `_meta`, set "
                 "`_meta.reviewed_by` and `_meta.reviewed_at`, and bump `rules_version`.")
    lines.append("")
    lines.append("## Source legend")
    lines.append("")
    for s in SOURCES:
        lines.append(f"- **{s.upper()}** — {SOURCE_FULL[s]}")
    lines.append("")
    lines.append("---")
    lines.append("")

    for key in all_keys:
        rules = {s: by_source[s].get(key) for s in SOURCES}
        # Display name + unit pulled from any present source.
        display = next((r["display_name"] for r in rules.values() if r), key)
        unit = next((r["unit"] for r in rules.values() if r), "")
        lines.append(f"## {display} (`{key}`)")
        lines.append("")
        lines.append(f"- Unit: **{unit}**")
        lines.append(f"- Interactions across sources: {_interactions(rules)}")
        lines.append("")
        # Reference intake table
        lines.append("**Reference Intake (RI) per life stage**")
        lines.append("")
        lines.append("| Life stage | KDCA | NIH | CNS | MHLW |")
        lines.append("|---|---|---|---|---|")
        for stage in LIFE_STAGES:
            row = [stage] + [_life_stage_value(rules[s], stage, "reference_intake") for s in SOURCES]
            lines.append("| " + " | ".join(row) + " |")
        lines.append("")
        lines.append("**Upper Limit (UL) per life stage**")
        lines.append("")
        lines.append("| Life stage | KDCA | NIH | CNS | MHLW |")
        lines.append("|---|---|---|---|---|")
        for stage in LIFE_STAGES:
            row = [stage] + [_life_stage_value(rules[s], stage, "upper_limit") for s in SOURCES]
            lines.append("| " + " | ".join(row) + " |")
        lines.append("")
        lines.append("---")
        lines.append("")

    # Marking sheet
    lines.append("## Marking sheet")
    lines.append("")
    lines.append("Tick the cell + add a comment line below the row when the cell is anything other than ✅. "
                 "Promotion to `stable` happens column by column — a source is only promoted once every row in its column is approved.")
    lines.append("")
    lines.append("| Nutrient | KDCA | NIH | CNS | MHLW |")
    lines.append("|---|---|---|---|---|")
    for key in all_keys:
        display = next((by_source[s][key]["display_name"] for s in SOURCES if key in by_source[s]), key)
        lines.append(f"| **{display}** | ☐ | ☐ | ☐ | ☐ |")
    lines.append("")
    lines.append("### Reviewer sign-off")
    lines.append("")
    lines.append("- Reviewer name (printed): ____________________________")
    lines.append("- Credential / license #: ____________________________")
    lines.append("- Jurisdiction (KR / US / CN / JP / other): ____________________________")
    lines.append("- Date (YYYY-MM-DD): ____________________________")
    lines.append("- Signature: ____________________________")
    lines.append("")
    lines.append("After sign-off, capture the same fields inside each promoted source file's `_meta`:")
    lines.append("```json")
    lines.append('"_meta": {')
    lines.append('    "rules_version": "1.0.1",')
    lines.append('    "status": "stable",')
    lines.append('    "reviewed_by": "<name>, <credential>",')
    lines.append('    "reviewed_at": "YYYY-MM-DD",')
    lines.append('    "review_packet_revision": "<git sha of the markdown packet that was signed>"')
    lines.append("}")
    lines.append("```")
    return "\n".join(lines) + "\n"


def main() -> int:
    loaded = _load()
    out = render(loaded)
    OUT.write_text(out, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(out.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
