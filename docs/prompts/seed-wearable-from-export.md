# Prompt: Seed `wearable_daily_metrics` from an Apple Health export

> Hand this file to Claude on the machine that has Supabase access. Claude
> should follow the steps below verbatim, asking only when something is
> genuinely ambiguous (e.g. the user UUID is not obvious).

## Objective

Load **the user's full Apple Health export** (~7 years of biometric rollups)
into the Supabase `wearable_daily_metrics` table so the mobile app's
recovery card renders against real data instead of fixture / synthetic
values.

## Preconditions

1. This computer has the latest `main` checked out
   (`9ccc4af` or newer — i.e. `scripts/seed-wearable-from-export.py` exists,
   migration `20260510000300_wearable_garmin_source.sql` is present).
2. Supabase is linked + writable from this machine (the user has worked
   with it before — `supabase db push --linked` should succeed).
3. The 4 newer migrations are applied to the live DB:
   - `20260509000100_wearable_sleep_stages_and_hr_distribution.sql`
   - `20260510000100_recovery_suggested_evidence_topics.sql`
   - `20260510000200_evidence_cards_draft_seed.sql`
   - `20260510000300_wearable_garmin_source.sql`

   Verify with `supabase db push --linked` (idempotent — re-running prints
   "no changes" when fully applied).
4. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in the user's env
   (or available from `supabase status` / dashboard).
5. The user knows the demo-user UUID they want to seed (their own auth
   account). If they don't, fetch with:
   ```bash
   psql "$DATABASE_URL" -c "select id, email from auth.users order by created_at desc limit 5;"
   ```
   …or look in Supabase Studio → Authentication → Users.

## Step 1 — Make sure the FULL JSON exists on this computer

The fixture file is gitignored, so it is NOT in the repo. Two paths:

### Path A: copy it from the originating computer

If you (the operator) already generated it on another machine, transfer
the file to:

```
nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json
```

…via scp / AirDrop / Dropbox / iCloud Drive. Size ~1.3 MB.

### Path B: regenerate from `export.xml` if available locally

If the user has the original `export.xml` on this machine:

```bash
python3 nutriSenseApp/scripts/analyze-apple-health-export.py \
    "/path/to/Apple Health export/내보내기.xml" \
    --out /tmp/health-inventory.json \
    --full nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json
```

(Streaming `iterparse` — handles 500MB-1GB files in <500MB RAM. Output is
~1.3 MB JSON.)

### Sanity check

```bash
ls -lh nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json
python3 -c "import json; d=json.load(open('nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json')); print('rollups:', len(d['rollups']), 'span:', d['window_start'], '~', d['window_end'])"
```

Expected: `rollups: 2621 span: 2019-03-04 ~ 2026-05-06` (numbers will
differ per user, but rollups should be a few thousand).

## Step 2 — Dry-run the seed to verify shape

This skips network calls and prints the first transformed row. Do this
first so a wrong `--user-id` is caught before any real insert.

```bash
DEMO_USER_ID="<the user's auth UUID — see Preconditions step 5>"

python3 scripts/seed-wearable-from-export.py \
    nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json \
    --user-id "$DEMO_USER_ID" \
    --dry-run
```

Expected output (first 2 lines):

```
loaded 2,621 rollup rows from ... (1,941 with at least one signal), source='apple_health_export_xml', user_id=...
--dry-run: printing the first row and stopping.
{ "user_id": "...", "source": "apple_health_export_xml", "metric_date": "2019-03-04", ... }
```

## Step 3 — Run the actual seed

```bash
# Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY must be exported.
# If unset, the script will fail with a clear message before sending any HTTP.

python3 scripts/seed-wearable-from-export.py \
    nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json \
    --user-id "$DEMO_USER_ID" \
    --truncate-existing
```

`--truncate-existing` deletes any rows already in the table for that user
before inserting, which makes the run deterministic. Omit it if you want
to merge with existing data (the upsert is idempotent on
`user_id, source, metric_date` — same day overwrites the same row).

Expected output (final line):

```
done. 2,621 rows upserted.
```

Total HTTP requests: roughly `2621 / 200 ≈ 14 batches` plus one DELETE
when `--truncate-existing` is set. Should complete in 10-30 seconds
depending on latency.

## Step 4 — Verify the data landed

Run this SQL (Supabase Studio → SQL Editor, or `psql`):

```sql
select
    count(*)                              as total_rows,
    min(metric_date)                      as first_day,
    max(metric_date)                      as last_day,
    count(*) filter (where hrv_sdnn_ms is not null)       as days_with_hrv,
    count(*) filter (where sleep_hours is not null)       as days_with_sleep,
    count(*) filter (where deep_sleep_hours is not null)  as days_with_stages
from public.wearable_daily_metrics
where user_id = '<the same demo-user UUID>'
  and source  = 'apple_health_export_xml';
```

Expected for our reference export:

| total_rows | first_day  | last_day   | days_with_hrv | days_with_sleep | days_with_stages |
|-----------:|------------|------------|--------------:|----------------:|-----------------:|
| 2,621      | 2019-03-04 | 2026-05-06 |           764 |          ~1900  |             ~235 |

Numbers will differ per user, but `total_rows` should match the dry-run
count and `first_day` / `last_day` should span the user's data window.

## Step 5 — Trigger a recovery analysis

Once the rollups are in, run the analyzer for one specific day to confirm
the engine + persistence path works. Easiest from the backend:

```bash
# Start the backend locally (or use a running deployment)
cd backend-api
python3 -m uvicorn app.main:app --reload --port 8000
```

Then from another shell:

```bash
# Need a JWT for the user — easiest way is to sign in via the mobile app
# once and grab the token from the auth context. For this verification
# the simpler path is to use Supabase's SQL editor to run the analyzer
# directly... actually no, the analyzer is FastAPI-only. So:

# Option A: open the mobile app pointed at this backend, sign in, the
#           home tab will trigger /v1/recovery/today which runs analyze
#           on-demand if no summary exists.
# Option B: curl with a fresh JWT:
JWT="<auth JWT — get via supabase.auth.signInWithPassword in any shell>"
curl -X POST http://localhost:8000/v1/recovery/analyze \
    -H "Authorization: Bearer $JWT" \
    -H "Content-Type: application/json" \
    -d '{"as_of": "2022-11-07"}'
```

For the reference export, `as_of = 2022-11-07` should return:

```json
{
  "summary": {
    "recovery_status": "strained",
    "uncertainty_level": "high",
    "caution_signals": [
      {"code": "RHR_ELEVATED", "delta_pct": 5.7, "severity": "caution"},
      {"code": "HRV_STRONG_DOWNTREND", "delta_pct": -24.2, "severity": "caution"}
    ],
    "suggested_focus_areas": ["sleep", "hydration", ...],
    "suggested_evidence_topics": ["elevated_resting_hr", "low_hrv", "alcohol_and_hrv", ...]
  }
}
```

If you get `recovery_status: "insufficient_data"` instead, the rollups
are not visible to the analyzer — most likely the `user_id` you seeded
with doesn't match the user logged in (the JWT's `sub` claim must equal
the seeded `user_id`).

## Pitfalls & how to recover

- **`HTTP 400 — check constraint violated`** on upsert
  → The migration `20260510000300_wearable_garmin_source.sql` isn't applied.
  Run `supabase db push --linked` and retry.

- **`HTTP 401`** on upsert
  → `SUPABASE_SERVICE_ROLE_KEY` is wrong or you used the `anon` key by mistake.
  Anon key is RLS-bound and can't write across users. Get the service_role
  key from Supabase Studio → Settings → API → `service_role`.

- **0 rows after seed** (dry-run looked fine, real run silent-passed)
  → The `--user-id` UUID doesn't exist in `auth.users`. Foreign key
  constraint on `wearable_daily_metrics.user_id` would normally reject this,
  but service_role can override; double-check via the SQL in Step 4.

- **All days return `insufficient_data`**
  → Engine requires ≥7 days of baseline. If the seed only loaded a few
  days (because the FULL JSON was the 28-day one by mistake), confirm
  the file by `python3 -c "import json; print(len(json.load(open('nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json'))['rollups']))"`.
  Should print 2,000+ for the FULL file; 28 means you grabbed the wrong one.

- **`apple-health-export-FULL.json` doesn't exist on this machine**
  → See Step 1 paths A or B. The file is intentionally gitignored
  (per-user biometric data).

## What "done" looks like

1. SQL count returns several thousand rows for the demo user.
2. `/v1/recovery/analyze` for a known-good date (e.g. 2022-11-07) returns
   `recovery_status` other than `insufficient_data`.
3. Mobile app, signed in as the demo user, with
   `EXPO_PUBLIC_USE_HEALTH_FIXTURE=0` and pointing at the backend, renders
   the recovery card with real cautions and topics (not the synthetic
   fixture content).
