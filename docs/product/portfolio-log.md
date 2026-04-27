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
