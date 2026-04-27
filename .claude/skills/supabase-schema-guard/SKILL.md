---
name: supabase-schema-guard
description: Safely evolve Supabase/Postgres schema, migrations, and RLS with security and client sync in mind.
---

# Supabase schema guard

Use this skill when adding or changing tables, policies, functions, or migrations in `/supabase` (planned). Also applies to Supabase client code in `nutriSenseApp/` and `/backend-api`.

## Preconditions

- Understand current RLS: which roles exist (anon, authenticated, service_role) and what each may do on which tables.
- Check whether `nutriSenseApp/` uses generated TypeScript types (e.g. `supabase gen types typescript`) or manual type files.
- For any breaking change, identify which code in `nutriSenseApp/` and `/backend-api` must deploy in lockstep — log in `docs/product/portfolio-log.md`.

## Key tables (update this section as schema is defined)

- `profiles` — user identity and health context; RLS: authenticated users can read/write their own row only.
- `supplement_logs` — user's logged supplement intake; RLS: authenticated, own rows only.
- `supplements_catalog` — global ingredient/product catalog; RLS: all authenticated users can read; service_role can write.
- `ocr_sessions` — raw OCR results pending user review; RLS: authenticated, own rows only; delete or archive after user confirmation.

## Migration discipline

- Use Supabase migration files — not ad-hoc SQL executed manually.
- Filename convention: `YYYYMMDDHHMMSS_short_description.sql`.
- Migrations must be idempotent or clearly documented where they are not.
- Add indexes for new foreign keys and columns used in common `WHERE` or `ORDER BY` clauses.
- No destructive changes (`DROP COLUMN`, `DROP TABLE`) without a backfill or multi-step rollout plan.

## RLS rules

- **Default-deny posture**: no policy = no access. Write explicit policies per operation (SELECT, INSERT, UPDATE, DELETE) per role.
- Auth check pattern for user-scoped tables: `auth.uid() = user_id`.
- `service_role` bypass is powerful — restrict its use to `/backend-api` server code only; never expose the service key in `nutriSenseApp/`.

## After schema change

- Regenerate or manually update TypeScript types if `nutriSenseApp/` uses generated types.
- Note any mobile or `/backend-api` code that must deploy in lockstep with the migration.
- Log cross-package schema changes in `docs/product/portfolio-log.md`.

## Storage buckets

- Supplement label images: dedicated bucket with authenticated-user-scoped upload/read policies.
- Never store raw OCR payloads in Storage without a defined retention and deletion policy.

## Open Questions

- [ ] Will Supabase Edge Functions be used, or does all server logic route through `/backend-api`?
- [ ] Is there a database branching / preview environment strategy for development?

## Done when

Policies reviewed for least privilege, migrations apply cleanly, dependent clients updated or flagged, and any cross-package sequencing is logged in `portfolio-log.md`.
