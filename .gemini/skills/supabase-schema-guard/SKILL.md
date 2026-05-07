---
name: supabase-schema-guard
description: Safely evolve Supabase/Postgres schema, migrations, and RLS with security and client sync in mind.
---

# Supabase schema guard (Gemini)

Use this skill when adding migrations, changing table shape, modifying RLS policies, or adding a new schema domain (e.g. wearable / recovery / evidence per the 2026-05-04 pivot).

**Canonical body**: [`.claude/skills/supabase-schema-guard/SKILL.md`](../../../.claude/skills/supabase-schema-guard/SKILL.md). Read that file for migration patterns, RLS templates, and rollback strategy.

## Trigger
- New migration file under `/supabase/migrations/`
- RLS policy change
- New table or column added (especially the wearable / recovery / evidence tables tracked under B011)
- Type generation needs to re-sync with the mobile app

## Always
- Per-role policies (anon, authenticated, service_role) explicit on every new table
- service_role-only writes for the analyzer / evidence / review tables
- TypeScript types regenerated and the mobile app's `types/database.ts` updated in the same pass
- Rollback or forward-fix plan documented before risky DDL
