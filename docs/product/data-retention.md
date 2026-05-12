# Data retention policy

> Created 2026-05-12 alongside migration `20260512000200_retention_policy`. This is the operator-facing spec for `public.retention_policy` + `public.run_retention()`. Closes blocker B018.

## What this exists for

At 3-year scale, "we keep everything forever" is no longer a defensible answer to:

- a Supabase / cloud bill on multi-GB tables that grew silently,
- a PIPA / GDPR auditor asking when raw user input is purged,
- a user asking "what data do you still have on me?".

The retention policy makes those answers **explicit, table-by-table, in SQL** — not buried in a code comment.

## Policy table

`public.retention_policy` is the source of truth. Each row binds a `table_name` to a `ttl_days` value, the `age_column` that carries the row's age, and a `rationale` line so the choice survives turnover.

`ttl_days = NULL` means **keep forever** (deletion only via the user-level cascade on account delete). It is explicit rather than absent so an audit can confirm every user-owned table has a deliberate decision.

## Initial policy (2026-05-12 seed)

| Table | TTL | Age column | Why |
|---|---|---|---|
| `ocr_sessions` | 90 days | `created_at` | Contains raw user-supplied label text + confidence diagnostics. PIPA data-minimisation — keep just long enough for OCR review + analyst replay. |
| `ai_explanations` | 365 days | `created_at` | Per-call AI audit. Reproducible from inputs; 1 year covers retrospective + legal-hold scenarios. |
| `ai_assistant_sessions` | 365 days | `created_at` | Mirrors `ai_explanations` so the audit pair never goes half-orphaned. |
| `api_idempotency_keys` | 7 days | `created_at` | Operational dedup window only. |
| `wearable_daily_metrics` | **keep forever** | `metric_date` | Training history is the product. 7+ years of trend matters for the active-user persona. |
| `recovery_summaries` | **keep forever** | `as_of` | Analyzer outputs are the user's own baseline reference + audit trail. |
| `recent_state_logs` | **keep forever** | `metric_date` | Sparse subjective state captures. Small footprint, high analytical value paired with wearable history. |

Tables NOT listed (e.g. `profiles`, `supplement_logs`, `nutrient_entries`, `user_consents`, `profile_audit_log`, `wearable_connections`) are kept indefinitely via the same cascade-on-account-delete rule. Adding them to the policy is the right move if a per-table TTL is ever decided.

## Running retention

`public.run_retention()` is a single SQL function. Calling it once iterates every row of `retention_policy` and deletes aged rows; the return value is a JSONB summary, e.g.

```json
{
  "ocr_sessions": 1402,
  "ai_explanations": 17,
  "ai_assistant_sessions": 17,
  "api_idempotency_keys": 9
}
```

`wearable_daily_metrics` / `recovery_summaries` / `recent_state_logs` are skipped because their `ttl_days` is NULL.

### Scheduling on Supabase

The migration creates the function but does **not** schedule it. Two paths:

1. **pg_cron (recommended for Supabase Pro / Team plans)** — enable the `pg_cron` extension in Dashboard → Database → Extensions, then run:
   ```sql
   SELECT cron.schedule(
       'nutrisense-retention-daily',
       '15 3 * * *',          -- 03:15 UTC daily, off peak
       $$SELECT public.run_retention();$$
   );
   ```

2. **External worker** — a GitHub Action / Cloudflare Worker / FastAPI cron route hits `POST /v1/admin/retention/run` (route not yet implemented) which calls the function via the service-role client. Use this on the Free plan or in self-hosted setups without pg_cron.

### One-off manual run

```sql
SELECT public.run_retention();
```

Safe to run any time. Idempotent (a second immediate run returns zeros for tables that had nothing else aged out).

## Editing the policy

Two valid paths:

1. **Studio SQL editor** with service role — `UPDATE public.retention_policy SET ttl_days = 180 WHERE table_name = 'ocr_sessions';`
2. **A new migration** if the change is permanent. Edits should always include an `updated_at` bump and a comment in the rationale describing why.

Do **not** add UPDATE / DELETE policies to `retention_policy` for `authenticated` users — only service-role should write.

## What this does NOT cover

- **Soft-delete to cold storage** — the function hard-deletes. If the product ever needs "archive then drop", change `run_retention()` to INSERT into a `*_archive` table before the DELETE.
- **Per-user retention preference** — currently policy is system-wide. PIPA does not require per-user variability for our scope, but if a future enterprise contract demands it, add a `user_id` column to `retention_policy` and a fallback to system defaults.
- **Account deletion** — already covered by B015. Account delete cascades through every user-owned FK regardless of this policy.
