# Supabase state verification (B002)

A read-only check that the live Supabase project matches the repo's expected
schema and seed state. Run before any release, after pushing migrations, when
bringing up a new environment, or whenever you want to confirm a fresh clone
of the DB is "caught up."

## When to run

- Before tagging a release.
- After `supabase db push` (especially `--linked --include-all`).
- When standing up a new staging or production project.
- When a teammate's local clone behaves differently than yours — schema drift
  is the first thing to rule out.
- As part of the `phase-review` exit gate.

## What it checks

The script ([`scripts/verify-supabase-state.py`](../../scripts/verify-supabase-state.py)) runs read-only feature
probes against PostgREST using the service-role key:

1. **Tables exist** — 23 tables that should be present after every migration
   has been applied. Probed by selecting one defining column per table; HTTP
   200 = the table and that column are both reachable.
2. **Columns added by later migrations** — 22 columns that specific
   migrations add (e.g. `wearable_daily_metrics.deep_sleep_hours` from
   `20260509000100`, `profiles.height_cm` from `20260511000100`). A missing
   column means that specific migration's effect didn't land.
3. **Seed-data floor counts** — minimum row counts that should be present
   in `ingredient_aliases`, `supplements_catalog`, `evidence_cards`, and
   `retention_policy`. Below-floor counts warn (or fail with `--strict`).

It does NOT verify RLS policies — PostgREST can't introspect those cleanly
without a SQL-level call. See the [RLS verification SQL](#rls-verification)
section below for the manual snippet to run in Supabase Studio.

## How to run

```bash
export SUPABASE_URL="https://<project-ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="..."   # service_role, NOT anon
python3 scripts/verify-supabase-state.py
# add --strict to make seed-floor warnings fail the run
```

The script is stdlib-only (urllib + json) — no `pip install` required.

### Expected output (verified 2026-05-13 against the linked production project)

```
verifying https://<project-ref>.supabase.co ...

== tables (defining-column reachable) ==
  23 table checks ran

== columns added by later migrations ==
  22 column checks ran

== seed-data floor checks ==

== SUMMARY ==
  passed: 49
  warned: 0
  failed: 0

all required checks passed.
```

Exit code: `0` on full pass, `1` on any failure.

## When checks fail

| Failure | Meaning | Fix |
|---|---|---|
| `table X -> HTTP 404` | Table missing | The migration that creates the table didn't apply — `supabase db push --linked` |
| `table X -> HTTP 400 ... column does not exist` | Defining column missing | The script's expected column name is stale (rename the catalog) OR a later migration dropped it (re-validate the catalog) |
| `col X.Y from mig <id> -> HTTP 400` | Column missing on live DB | Migration `<id>` didn't apply. Check `supabase db diff` and re-push |
| `seed X count=N BELOW floor M` | Seed file didn't load fully | Re-run the seed (`supabase/seed/*.sql`) or the relevant catalog enrichment job |
| `seed X count probe -> HTTP <other>` | API or auth error | Service-role key wrong, project URL wrong, or PostgREST returned an unexpected status |

## Updating the catalog

Whenever a new migration adds a meaningful surface, edit
[`scripts/verify-supabase-state.py`](../../scripts/verify-supabase-state.py)
and add a new row to:

- `REQUIRED_TABLES` — when the migration creates a new table.
- `REQUIRED_COLUMNS` — when the migration adds a new column. Pair the
  column with the migration timestamp in the third tuple slot so the
  failure message points at the right file.
- `SEED_FLOORS` — when the migration ships seed data with a meaningful
  minimum row count.

Keep the catalog in sync as part of the migration PR — the verification
script is most useful when a stale row never has to mean "the script is
behind, not the DB."

## RLS verification

The script intentionally skips RLS. To verify the user-owned tables still
have RLS enabled and the expected `select policy = own rows only`, run this
in Supabase Studio's SQL editor:

```sql
-- Tables that should have RLS enabled.
SELECT
    n.nspname AS schema,
    c.relname AS table,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'profiles', 'supplement_logs', 'nutrient_entries', 'ocr_sessions',
    'analysis_runs', 'analysis_results', 'recent_state_logs',
    'ai_explanations', 'ai_assistant_sessions', 'wearable_connections',
    'wearable_daily_metrics', 'recovery_summaries', 'consultation_reports',
    'user_consents', 'profile_audit_log', 'api_idempotency_keys'
  )
ORDER BY c.relname;
```

Every row should show `rls_enabled = true`. Any `false` is a bug to file as
a new blocker — RLS off on a user-owned table is a confidentiality risk.

## What this fixes (B002)

Before this check, 33 migrations had been pushed incrementally to the linked
project but no single command confirmed all of their effects were present.
A fresh staging or production environment had no fast way to answer "is the
DB at the same level as `supabase/migrations/`?" — so a partial push, a
skipped migration, or a teammate's fork could silently drift from main.

The script makes that question a one-line answer.
