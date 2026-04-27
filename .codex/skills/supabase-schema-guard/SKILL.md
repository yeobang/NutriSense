---
name: supabase-schema-guard
description: Safely evolve Supabase/Postgres schema, migrations, and RLS with security and client sync in mind.
---

# Supabase schema guard

Use this skill when adding or changing tables, policies, functions, or migrations in `/supabase` (planned). Also applies to Supabase client code in `nutriSenseApp/` and `/backend-api`.

## Preconditions

- Know current RLS: which roles (anon, authenticated, service_role) have which permissions per table.
- Check whether `nutriSenseApp/` uses generated TypeScript types (`supabase gen types typescript`).
- Identify `nutriSenseApp/` and `/backend-api` code that must deploy in lockstep — log in `docs/product/portfolio-log.md`.

## Key tables (update as schema is defined)

- `profiles` — user identity and health context; RLS: own row only.
- `supplement_logs` — user logged intake; RLS: own rows only.
- `supplements_catalog` — global ingredient catalog; RLS: authenticated read, service_role write.
- `ocr_sessions` — raw OCR results pending review; RLS: own rows; delete/archive after confirmation.

## Migration discipline

- Use Supabase migration files — no ad-hoc SQL.
- Filename: `YYYYMMDDHHMMSS_short_description.sql`.
- Idempotent where possible; document exceptions.
- Index new FK columns and common filter columns.
- No `DROP COLUMN` / `DROP TABLE` without backfill or multi-step rollout plan.

## RLS rules

- Default-deny: no policy = no access. Explicit policies per operation per role.
- User-scoped tables: `auth.uid() = user_id`.
- `service_role` bypass: `/backend-api` server only, never `nutriSenseApp/`.

## After schema change

- Regenerate or update TypeScript types in `nutriSenseApp/`.
- Note lockstep deploy requirements.
- Log cross-package changes in `docs/product/portfolio-log.md`.

## Storage buckets

- Supplement label images: authenticated-user-scoped bucket policies.
- Raw OCR payloads need a defined retention/deletion policy before storing.

## Done when

Least-privilege policies in place, migrations apply cleanly, dependent clients updated or flagged, lockstep sequencing logged.
