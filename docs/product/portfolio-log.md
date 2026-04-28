# Portfolio log

<!-- Update when: a cross-package decision is made, a milestone is reached, or a major direction change occurs. Append newest entries first. -->

Use this file to record **cross-package**, **program-level**, or **historical** decisions that do not belong in a single package's README or PR description.

## How to use

- Append new entries **newest first** under the log section.
- Use absolute dates (YYYY-MM-DD). Never use "next Thursday" or "last sprint."
- Keep entries short: **Decision**, **Rationale**, **Owner**, **Links**.

---

## Template (copy for new entries)

```text
### YYYY-MM-DD — Title
- **Decision**:
- **Rationale**:
- **Owner**:
- **Links**:
```

---

## Log

### 2026-04-29 — End-to-end audit: provider wiring, theme constants, auth status code
- **Decision**: After user reported a runtime crash ("useScanContext must be used within ScanContextProvider"), do a full audit and fix all blocking issues for the login → scan → review → analyze → save flow.
- **Root causes found**:
  1. `_layout.tsx` imported `ScanContextProvider` but never wrapped the Stack in it. Any screen calling `useScanContext` (front-scan, ocr-review, result-summary) crashed at render.
  2. `constants/theme.ts` was missing many keys that screens already referenced: `Gradients` export, `Typography.{titleL, titleXL, body, captionStrong, sectionHeader}`, `Spacing.{screen, section, card, badge, stack}`, `Colors.{surfaceMuted, textSoftInverse, keep, highlight}`. TypeScript reported them but the app silently used `undefined` styles at runtime.
  3. `Card` component did not declare `'soft'` or `'floating'` variants although three screens used them.
  4. `_bearer_scheme = HTTPBearer(auto_error=True)` returned 403 on missing token; tests and mobile expected 401.
  5. `front-scan` and `result-summary` were not declared as `Stack.Screen` entries (Expo Router auto-discovers them, but listing them keeps presentation/animation explicit).
- **Fixed**:
  - Wrap app tree in `ScanContextProvider`; declare `front-scan` + `result-summary` Stack.Screen entries.
  - Extend `theme.ts` with all missing keys (semantic aliases backed by the existing primary/accent palette).
  - Add `'soft'` + `'floating'` to `Card` variant union with proper styles.
  - Switch `HTTPBearer(auto_error=False)` and raise 401 ourselves for the missing-token branch.
  - Cast `supabase.from('profiles').update()` for the schema-types-not-generated TS error in profile-setup.
- **Verification**: backend `pytest --ignore=tests/integration` 234/234 pass (was 227 + 7 auth-rejection failures); mobile `tsc --noEmit` exits with 0 errors (was 60+); lint 0 errors / 24 cosmetic warnings.
- **Owner**: claude
- **Links**: nutriSenseApp/app/_layout.tsx, nutriSenseApp/constants/theme.ts, nutriSenseApp/components/shared/Card.tsx, nutriSenseApp/components/haptic-tab.tsx, backend-api/app/core/auth.py

### 2026-04-28 - Remote DATABASE_URL switched to Supabase pooler
- **Decision**: Replace the User-level `DATABASE_URL` direct host `db.ypbzsfkhkvcjeyxpekbt.supabase.co` with the Supabase pooler URL from `supabase/.temp/pooler-url`, preserving the existing database password and adding `sslmode=require`.
- **Rationale**: The direct DB hostname only resolved to IPv6 in the local environment and `psql` failed before authentication. The pooler hostname resolves to IPv4 and supports the same project database credentials.
- **Owner**: codex
- **Result**: `psql` connectivity works with the fixed URL. `supabase/seed/supplements_catalog_seed.sql` applies idempotently and `public.supplements_catalog` contains 31 rows.
- **Links**: `supabase/seed/supplements_catalog_seed.sql`, `supabase/.temp/pooler-url`

### 2026-04-28 — Seed directory consolidation (seeds/ → seed/) before remote DB apply
- **Decision**: Move `supabase/seeds/ingredient_aliases_core.sql` into `supabase/seed/` (singular — Supabase CLI default). Drop the supplements_catalog INSERT block from that file and rebind every ingredient_aliases row to UUIDs already inserted by the existing `supplements_catalog_seed.sql`.
- **Rationale**: Two seed dirs (`seed/` and `seeds/`) coexisted, and my new file would have inserted a parallel set of supplements_catalog rows with different UUIDs from the ones the existing seed already provisions. `supabase db reset` only auto-runs files in `seed/`, so the multilingual aliases would have been silently skipped on the standard path. Consolidation also means a single apply order: `supplements_catalog_seed.sql` → `ingredient_aliases_core.sql`, both idempotent.
- **UUID rebind**: Vit C 0002, Vit D3 0003, B12 0010, Calcium 0013, Magnesium 0014, Iron 0015, Zinc 0016, Omega-3 0020.
- **Out of scope**: Actual remote DB apply still pending (user installing Supabase CLI tonight).
- **Owner**: claude
- **Links**: commit d93e395; supabase/seed/ingredient_aliases_core.sql; supabase/seed/supplements_catalog_seed.sql

### 2026-04-28 — Autonomous core-logic loop: cycles 2-4 (analysis engine + multilingual + E2E)
- **Decision**: Ship per-life-stage analysis thresholds, multilingual ingredient resolution, and end-to-end pipeline test in three back-to-back commits without per-task user gating.
- **Rationale**: User's product is photo-first label scanning across ko/en/ja/zh — the engine had no rules file (would crash) and the normalization fixture was English-only, so neither feature was operational. With these in place, the same Korean prenatal vitamin gives different classifications for an adult vs pregnant adult user, which is the actual product promise.
- **What changed**:
  - rules/1.0.0.json: 8 core nutrients × 6 life stages × RDA + UL, plus ko/en/ja/zh aliases (KDCA bootstrap, provisional)
  - engine: profile_context parameter, _resolve_threshold helper, pregnancy override
  - analysis_service: fetches profile from DB and forwards to engine; preview + create_run both wired
  - normalization fixture: aliases_by_lang for 8 nutrients (~110 strings); single-CJK-char regex fix
  - supabase/seed/ingredient_aliases_core.sql: idempotent 8-supplement + ~110-alias seed
  - tests: 32 engine + 44 normalization + 17 E2E pipeline = 93 new/updated tests, 227 total pass
- **Side fixes uncovered**: create_analysis_run was unpacking 4-tuple from a 6-tuple engine return (broken at runtime); preview_analysis was 3-unpacking a 2-tuple gate result; supplements/log route had stale "deferred/501" branch even though the service has been calling create_supplement_log_tx via RPC.
- **Owner**: claude (autonomous mode, guardrails respected)
- **Out of scope (deferred to user)**: B004 deployment target, B005 KDCA-vs-NIH formal pick, applying migrations + seed to remote Supabase, B008 mobile recent-state screen.
- **Links**: commits a81b210, 11419b0, 2b2a8a6, 26d2a2a; backend-api/app/analysis/rules/1.0.0.json; supabase/seed/ingredient_aliases_core.sql; backend-api/tests/test_pipeline_e2e.py

### 2026-04-28 — State files synced + autonomous core-logic loop kicked off
- **Decision**: Move B003 to resolved (R009), narrow B002 to "DB apply + verify" only, narrow B008 to "recent-state screen only" (profile health fields shipped 2026-04-27). Begin autonomous loop targeting analysis engine + multilingual normalization + E2E pipeline.
- **Rationale**: Commit 04d67ce (2026-04-27) shipped POST /v1/ai/explain, 3 new migrations, and profile health fields, but state files weren't updated, so future sessions would mis-prioritize. Audit also revealed `backend-api/app/analysis/rules/1.0.0.json` is missing (engine crashes), and normalization pipeline reads only an English in-memory fixture instead of the multilingual DB table — both are core blockers for the actual product flow.
- **Owner**: claude (autonomous mode)
- **Guardrails**: Skip B004 (deploy target), B005 (KDCA vs NIH formal pick), remote Supabase migration apply, and any user-visible health copy. Commit per unit, update session-brief each cycle, surface blockers (don't bypass).
- **Links**: backend-api/app/api/routes/ai.py, supabase/migrations/20260427*.sql, .claude/state/session-brief.md, memory/feedback_autonomous_mode_guardrails.md

### 2026-04-27 — Supabase client storage made platform-aware

- **Decision**: `lib/supabase.ts` now selects auth storage by platform: AsyncStorage on native (lazy `require`), `window.localStorage` on web, no-op shim during Node prerender. AsyncStorage is no longer imported unconditionally.
- **Rationale**: Expo Router runs static web prerender in Node when `app.json` has `web.output: "static"`. AsyncStorage 2.x reads `window` at module init, throwing `ReferenceError: window is not defined` and crashing the dev server before it could start. Platform-gated storage keeps native sessions unchanged while making prerender safe.
- **Owner**: Claude Code
- **Links**: `nutriSenseApp/lib/supabase.ts`, `nutriSenseApp/app.json`

### 2026-04-27 — Gemini 2.5 Flash as primary OCR VLM

- **Decision**: Replaced pure Google Cloud Vision + regex OCR pipeline (Stage 1–2) with Gemini 2.5 Flash as the primary VLM extractor. Vision API + regex pipeline retained as fallback. Model: `gemini-2.5-flash` via `google-genai>=1.10.0` SDK. `gemini_api_key` added to `Settings` and `.env`.
- **Rationale**: Gemini Flash handles multilingual label layouts (Korean/Japanese/Chinese/English) in a single VLM call, eliminating the fragile regex parsing stage. `gemini-2.0-flash` had quota=0 on the active API key; switched to `gemini-2.5-flash`. Free tier: 1,500 req/day.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`, `backend-api/app/services/ocr_service.py`, `backend-api/app/config.py`, `backend-api/requirements.txt`

### 2026-04-27 — Project file recovery from Codex sessions

- **Decision**: Restored missing Expo config files, Supabase pregnancy/allergies migration, backend Supabase integration tests, and missing mobile shared components from Codex session history where available. Recreated `.gitignore` and `eslint.config.js` from Expo defaults where body text was not present in logs.
- **Rationale**: The project directory had lost critical files and `nutriSenseApp` could not install dependencies. Recovery restores the local app/tooling baseline and preserves the pregnancy/allergies schema migration needed by product direction. A full Codex rollout Add/Update scan later restored `backend-api/tests/README.md` and confirmed no remaining Add/Update-touched files are missing.
- **Owner**: Codex
- **Links**: `nutriSenseApp/package.json`, `nutriSenseApp/app.json`, `supabase/migrations/20260421000100_profiles_pregnancy_allergies.sql`, `backend-api/tests/integration/test_supabase_persistence.py`

### 2026-04-11 — OCR provider decision + backend/supabase scaffold

- **Decision**: OCR provider = Google Cloud Vision API (`document_text_detection`). Free tier (≤1,000 units/month). Images routed through `/backend-api` — never sent device-to-Google directly. Scaffolded `/backend-api` (FastAPI + normalization pipeline) and `/supabase` (migrations for `profiles`, `supplement_logs`, `supplements_catalog`, `ocr_sessions` + RLS policies). Confidence thresholds: high ≥ 0.85, low < 0.70 (env-configurable).
- **Rationale**: Cloud Vision offers strong accuracy for printed label text without on-device model complexity. Free tier is sufficient for early development and beta. Routing through `/backend-api` keeps the service key server-side only.
- **Owner**: Team
- **Links**: `docs/product/system-architecture.md`, `docs/product/engine-rules.md`, `/backend-api/`, `/supabase/`

### 2026-04-11 — Project OS initialization

- **Decision**: Populated `AGENTS.md`, `CLAUDE.md`, `docs/product/` canon (7 files), 7 agent role files, 5 Claude skills, and 6 Codex skills. Fixed `portfolio-ops.md` (was a copy of `supabase-data.md`). Added `portfolio-ops` to `AGENTS.md` routing table.
- **Rationale**: Establish a durable operating system for the monorepo before feature development begins. Gives humans and LLM agents a shared, authoritative reference for product intent, boundaries, and handoff rules.
- **Owner**: Team
- **Links**: `docs/product/`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.codex/skills/`

### 2026-04-11 — Docs scaffold (initial)

- **Decision**: Created `docs/product/` directory with product-vision, system-architecture, ux-principles, engine-rules, release-criteria, agent-team-playbook, and portfolio-log.
- **Rationale**: Single place for humans and LLMs to align on product intent and engineering boundaries.
- **Owner**: Team
- **Links**: `docs/product/`

---

*(Add portfolio milestones, multi-package migrations, and major direction changes above.)*
