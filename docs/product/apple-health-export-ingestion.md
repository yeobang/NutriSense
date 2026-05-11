# Apple Health export.xml ingestion

A workflow for feeding a user's full Apple Health export into the database
as a deterministic mock-data source for testing, demos, and analyzer
validation at scale.

> Why this exists: the 28-day fixture (`apple-health-export-28d.json`) is
> great for unit / e2e tests but only exercises one slice of recovery
> patterns. The FULL export — typically 5-10 years, ~2,000-3,000 daily
> rollups — lets the recovery analyzer face real distributions, gap days,
> source-mixing, and outlier handling without us hand-fabricating any of it.

## TL;DR

```bash
# 1. Stream the XML (50MB-1GB+) and emit a small JSON dump.
python3 nutriSenseApp/scripts/analyze-apple-health-export.py \
    "/Users/<you>/Desktop/apple_health_export/내보내기.xml" \
    --out /tmp/health-inventory.json \
    --full nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json \
    --fixture nutriSenseApp/__tests__/fixtures/apple-health-export-28d.json \
    --end 2022-11-07  # picks the densest balanced HRV+sleep window

# 2. (Optional) seed a Supabase project with the full dump.
export SUPABASE_URL="https://<ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="..."
python3 scripts/seed-wearable-from-export.py \
    nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json \
    --user-id 00000000-0000-0000-0000-000000000001 \
    --truncate-existing
```

That's the entire workflow. Below is the **why** for each step.

## Stage 1 — Python extracts XML → JSON

`nutriSenseApp/scripts/analyze-apple-health-export.py` streams the XML
(`xml.etree.ElementTree.iterparse` + `elem.clear()`) so memory stays under
~500MB for the largest exports. It emits two outputs:

| Flag | Output | Purpose |
|---|---|---|
| `--out PATH` (required) | inventory JSON | record counts, source mix, sleep distribution, densest 28-day windows — used to pick a fixture window |
| `--fixture PATH --end YYYY-MM-DD` | 28-day rollup JSON | fast e2e fixture (~9 KB) |
| `--full PATH` | full-history rollup JSON | seed input for Stage 2 (~1-2 MB for 7 years) |

**The LLM never reads the raw XML.** Only the inventory + fixtures, all
small. If you're iterating with an AI agent, only show them the inventory
output — that's the contract.

Both fixture files are gitignored (`.gitignore` →
`nutriSenseApp/__tests__/fixtures/apple-health-export-*.json`) because
they're per-user biometric snapshots. Each developer regenerates locally.

### What the JSON rollup looks like

One row per calendar day in `[first_day_with_signal, last_day_with_signal]`.
Empty days are kept (so the analyzer's rolling-window math sees gaps as
gaps). Each row maps 1:1 to `wearable_daily_metrics` columns:

```json
{
  "metric_date": "2022-11-07",
  "sleep_hours": 7.5,
  "deep_sleep_hours": 1.4,
  "rem_sleep_hours": 1.8,
  "core_sleep_hours": 4.3,
  "resting_hr_bpm": 56.2,
  "hr_p10_bpm": 52.1,
  "hr_p50_bpm": 71.0,
  "hr_p90_bpm": 124.0,
  "hrv_sdnn_ms": 38.4,
  "respiration_rate": null,
  "workouts_summary": { "count": 1, "total_minutes": 45.0, "intensity_proxy": 45.0 },
  "training_load_7d": 312.5
}
```

### Sleep stages: union-merged across sources

Multi-device users (Apple Watch + Garmin Connect) record overlapping sleep
records. The script `_merge_intervals_hours` dedupes by unioning the
intervals — so a 9h sleep recorded twice does NOT count as 18h. Stage
detection only fires for the modern Apple Watch values
(`AsleepDeep` / `AsleepREM` / `AsleepCore`); legacy `AsleepUnspecified`
contributes to total sleep only.

## Stage 2 — Seed the database

`scripts/seed-wearable-from-export.py` (stdlib-only — `urllib` + `json`,
zero `pip install`) reads the FULL JSON and upserts one row per day into
`wearable_daily_metrics` via Supabase's PostgREST endpoint.

### Auth model

Uses the **service_role** key, which bypasses RLS by design. This is a
**dev tool** — the service_role key must never appear in the mobile app,
shipped backend env, or any CI log. Run the seed once from a local shell
with the env vars set:

```bash
export SUPABASE_URL="https://<ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<secret>"
python3 scripts/seed-wearable-from-export.py FULL.json \
    --user-id <demo-user-uuid>
```

### Idempotency

Upsert with `Prefer: resolution=merge-duplicates` on
`(user_id, source, metric_date)` (matches the table's `UNIQUE`
constraint). Re-running overwrites the same user's rollups rather than
duplicating them.

### Source vocabulary

`--source` defaults to `apple_health_export_xml`, which is honest about
the data's provenance and is allowed by the DB CHECK constraint
(`20260510000300_wearable_garmin_source.sql`). For testing the live
sync path (which goes through `source='apple_health'`), pass
`--source apple_health`.

### Truncate before insert

The first run on a clean DB doesn't need `--truncate-existing`. For
*repeatable* dev cycles, pass the flag — it deletes the user's existing
rollups so consecutive runs converge instead of growing.

### Dry run

`--dry-run` skips all HTTP requests, prints the first transformed row,
and exits 0. Use it to verify the user_id + source vocabulary before
hitting the real DB.

## Stage 3 — Use it

### Backend pytest (already wired)

`backend-api/tests/test_recovery_apple_health_export_e2e.py` has a
`test_full_export_seeds_and_analyzer_runs_across_history` test that:
- Loads `apple-health-export-FULL.json` (skips if absent).
- Upserts every rollup into an in-memory fake supabase.
- Runs the recovery analyzer on 5 sample dates spread across 7+ years.
- Asserts: every run completes, returns a valid status, populates
  `suggested_evidence_topics`, and at least one date escapes
  `insufficient_data` (sanity check).

This proves the analyzer scales to multi-year input without any live
network call.

### Mobile demo / staging

Once the dump is in a real Supabase project, sign in as the demo user
on the mobile app and you'll see:

- 7+ years of actual rollups in `wearable_daily_metrics`.
- Daily recovery card showing real cautions when the user's HRV / sleep
  / RHR drifted.
- AI explain inline panel pointing at real summary IDs.
- Stack-recovery cross-references firing when the user's stack matches
  active topics.

### Load + perf sanity

The full dump (~2,600 rows) is well under the row-count threshold where
Postgres would care. Use it to validate query plans on
`wearable_daily_metrics(user_id, metric_date)`-style queries the
recovery service issues nightly.

## Pitfalls

- **Don't commit either JSON file**. The gitignore catches them by
  pattern, but check `git status` before pushing. Both contain
  per-user biometric data.
- **Service_role key handling**. Never paste into chat, never ship in
  the mobile bundle, never log. The seed tool itself never logs the
  key; the only risk is the env var leaking via shell history. Use
  `unset SUPABASE_SERVICE_ROLE_KEY` after the seed if you're paranoid.
- **Two users in the same DB**. If you want two users with two separate
  exports, run the seed tool twice with different `--user-id` values.
  RLS will keep them isolated for normal client reads; only
  service_role tools see across users.
- **CHECK constraint mismatch**. If the dump's source doesn't match the
  DB CHECK (current: `'apple_health'` / `'apple_health_export_xml'` /
  `'garmin'`), the upsert 400s. The script defaults to
  `apple_health_export_xml`; adjust via `--source`.
