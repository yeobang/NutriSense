# System architecture

<!-- Update when: a new service is added, a package moves location, the OCR provider changes, supported languages change, or data flow between components changes. -->

## Monorepo layout

```
nutriSenseApp/           ← PRIMARY mobile app (Expo / React Native + expo-router)
v0-nutrisense-ui-design/ ← Design reference ONLY (Next.js) — not production; do not copy code blindly
backend-api/             ← Python FastAPI — OCR normalization, ingredient standardization, comparison engine, AI assistant
supabase/                ← Postgres schema, migrations, RLS policies, seeds
docs/product/            ← Product canon and engineering guidance
.claude/                 ← Claude Code agents and skills
.codex/                  ← Codex skills
```

`v0-nutrisense-ui-design/` exists to communicate design intent. Treat it as a wireframe with code, not as a production implementation. All feature work targets `nutriSenseApp/`.

## Current implementation maturity (refreshed 2026-05-02)

- `nutriSenseApp/` has the active app shell and primary screens. The full scan → OCR review → analysis → AI explain → save loop is wired end-to-end.
- `backend-api/` has: OCR normalization routes (Gemini 2.5 Flash primary, Vision API fallback), analysis engine with **per-source rules** (`1.0.0-{kdca,nih,cns,mhlw}.json`; default `kdca`, per-profile override via `profiles.reference_source`), product classifier, supplement log endpoint, **AI assistant routes (`/v1/ai/explain`, `/v1/ai/explain-preview`)**, consultation report generation, and 239 tests passing.
- `supabase/` has: initial schema, RLS, plus the **multilingual alias table** (`ingredient_aliases`, ~1100 rows across ko/en/ja/zh) and **recent-state log** (`recent_state_logs`) migrations applied. Catalog has ~158 canonicals after DSLD-driven enrichment (2026-05-02).
- Dev-time backend exposure: Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:8000`) wrapped by `backend-api/start.bat`; `EXPO_PUBLIC_BACKEND_API_URL` rotates per restart. Production hosting decision is still pending.

## Component map

### Mobile app — `nutriSenseApp/` (PRIMARY)

- Expo Router file-based routing under `app/`.
- Primary screens: splash, login/signup, profile setup, home (scan CTA + recent scan summary + stack count), recent state capture, front scan / product match, ingredient panel scan, OCR review, result summary, AI assistant panel, save to stack, stack, history, profile/settings.
- The scan flow has **two camera steps**: front scan (product identification) then ingredient panel scan (OCR extraction). Recent state is captured before the first scan.
- Communicates with Supabase directly (auth, data queries) and with `backend-api` (OCR normalization, comparison engine, AI assistant).
- State management: local component state and Supabase subscriptions; no global store layer defined yet.
- Platform targets: iOS and Android. Web is secondary and not required for MVP.

### Persistence and auth — Supabase

- Source of truth for all user-scoped data: profiles, wearable rollups, recovery summaries, supplement logs, supplement catalog, OCR sessions, evidence cards, expert review queue, AI assistant sessions.
- Postgres with Row Level Security; every table requires explicit per-role policies (anon, authenticated, service_role).
- Supabase Auth handles mobile sessions; `backend-api` validates tokens server-side via JWT.
- Migrations in `/supabase/migrations/`; TypeScript types (generated or manual) must stay in sync with the app.
- Supabase Storage for supplement label images (presigned upload from mobile).
- New domains added by 2026-05-04 pivot (migrations pending — tracked as B011): `wearable_connections`, `wearable_daily_metrics`, `recovery_summaries`, `evidence_cards`, `expert_review_queue`, `expert_review_audit`, `reviewers`, `ai_assistant_sessions`.

### Analysis and AI — `backend-api`

- Python + FastAPI.
- **Three-stream top-level pipeline** (see `pipeline-contract.md` and `wearable-recovery-spec.md` for full I/O):
  - **Recovery / wearable stream**: Wearable Data Agent (R1) → Recovery Analysis Agent (R2). Deterministic. Never AI. Emits `recovery_status` + `caution_signals[]` + `subjective_state_alignment`.
  - **Supplement-stack stream** (OCR sub-pipeline preserved): Stage 1 OCR Agent (Gemini 2.5 Flash primary, Google Cloud Vision fallback) → Stage 2 Parsing Agent → Stage 3 Normalization Agent (DB-backed multilingual alias matcher; KR/EN/JP/CN) → Stage 4 Analysis Engine Agent (deterministic, per-source rules KDCA/NIH/CNS/MHLW). Manual entry skips Stages 1–2 and feeds Normalization directly.
  - **Evidence + safety stream**: Evidence Agent (curated card retrieval, `reviewed` only) + Pharmacist Review Agent (queue + audit). Cards reach the assistant only after pharmacist / expert sign-off.
  - **Convergence**: AI Condition Assistant (Stage C1) — Groq + Llama 3.3 70B. Combines all three streams + profile + recent state. Never the analyzer.
- Versioned HTTP API — breaking changes require coordinated mobile + backend deploy, logged in `portfolio-log.md`.
- Reads from Supabase via service role for user profile, wearable rollups, catalog, evidence cards.
- Does not own persistent state; Supabase is the store.

### OCR sub-pipeline (3-stage, supplement-stack input only)

> Post 2026-05-04 pivot: this 3-stage pipeline is the **input mechanism for the supplement-stack stream**, not a top-level product pipeline. It is invoked when the user adds a supplement via the OCR review screen. Manual stack entry skips this entirely.

**Primary provider (2026-04-27): Gemini 2.5 Flash** via `google-genai>=1.10.0` SDK. Handles multilingual label layouts in a single VLM call. Current-key free-tier quota observed on 2026-05-02 is 20 requests/day, so production needs paid quota or caching/rate limits.

**Fallback provider: Google Cloud Vision API** (`document_text_detection`). Free tier: 1,000 units/month. Activates when `GEMINI_API_KEY` is not set or Gemini fails.

The mobile app uploads supplement or medicine label images to Supabase Storage. `backend-api` fetches them via signed URL. Label images are never sent directly from the device to the AI provider.

**Language support for MVP: Korean (ko), English (en), Japanese (ja), Chinese Simplified (zh-Hans) / Traditional (zh-Hant).**

The pipeline runs three independent stages inside `POST /v1/ocr/normalize`. Each stage is separately testable. See `.claude/agents/ocr-agent.md`, `.claude/agents/parsing-agent.md`, `.claude/agents/normalization-agent.md` for full I/O contracts.

```
Device camera / gallery
  → Supabase Storage (presigned upload; image persisted for audit)
  → backend-api: POST /v1/ocr/normalize
      ├─ [Stage 1 — OCR Agent]
      │    → fetch image from Storage (signed URL)
      │    → [Primary] Gemini 2.5 Flash: single VLM call → raw_text + ingredients
      │    → [Fallback] Google Cloud Vision API: document_text_detection (languageHints: ["ko","en","ja","zh"])
      │    → output: raw_text, symbol_confidence_scores, overall_confidence, detected_language
      │
      ├─ [Stage 2 — Parsing Agent]
      │    → input: raw_text, detected_language
      │    → de-noise per language (OCR confusions, whitespace, metadata lines)
      │    → structure detection (serving size, multi-column, 영양성분표 format)
      │    → output: structured rows (source_line, ingredient_raw, quantity_raw, unit_raw)
      │
      └─ [Stage 3 — Normalization Agent]
           → input: structured rows
           → unit normalization (mg, mcg, µg, IU → canonical form with explicit constants)
           → multilingual alias lookup → canonical_ingredient_id + match_confidence
           → catalog fuzzy match for unmatched items
           → output: normalized_ingredients + per-item confidence + overall_confidence + confidence_level
  → Mobile OCR review screen (user confirms, corrects, or retakes)
  → Confirmed data → Supabase: supplement_logs + nutrient_entries
  → ocr_sessions row updated: status = 'reviewed'
```

**Raw OCR output is not authoritative** until it has passed all three normalization stages AND been confirmed by the user on the review screen.

**Confidence thresholds (configurable via env):**

| Score | Level | Mobile behavior |
|-------|-------|----------------|
| ≥ 0.85 | High | Show result with soft "please verify" prompt |
| 0.70–0.84 | Medium | Show "Needs review" badge; editing encouraged |
| < 0.70 | Low | Force edit or retake; no direct save |

### AI assistant (Stage 5)

- Route within `backend-api`: `POST /v1/ai/explain`
- Input: user profile (age, sex, conditions, medications, allergies, pregnancy status), current supplement stack, normalized ingredient list from Stage 3, comparison engine output from Stage 4, recent state (fatigue, poor sleep, stress, stomach discomfort, custom note), optional user question
- Output: structured explanation (`summary`, `caution_notes`, `suggested_actions`, `disclaimer`)
- The assistant receives Analysis Agent output as **read-only**. It must not override, recompute, or contradict any classification.
- Context is assembled server-side — the mobile app never sends raw profile or stack data to the AI model directly.
- All AI responses are safety-reviewed; any response implying diagnosis, prescribing, or medical certainty is a bug.
- Responses are stored for audit: `user_id`, `analysis_run_id`, `request_context_hash`, `response_json`, `model_version`
- The disclaimer `"이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."` is always present in the response and always rendered by the mobile app.

## Ingredient standardization layer

Because labels appear in four languages, a canonical ingredient mapping is required before any comparison can happen.

```
Raw OCR ingredient name (any language)
  → Multilingual alias lookup: ko/en/ja/zh alias → canonical_ingredient_id
  → If match found: use canonical_ingredient_id for comparison
  → If no match: mark as unmatched (UNMATCHED_CATALOG), flag for review
  → Unit normalization: convert to canonical unit for this ingredient
  → Comparison engine: compare against current stack by canonical_ingredient_id
```

The multilingual alias table (`ingredient_aliases`) grows from:
- Curated internal data
- User corrections that are confirmed and reviewed
- Official label data from real scans

This is a deliberate "service first, database grows with usage" strategy.

## Boundaries

| Concern | Owner | Notes |
|---------|-------|-------|
| Screen flow and components | `nutriSenseApp/` | Expo Router, React Native; mobile is primary |
| Auth session and row access | Supabase | RLS enforced at DB level |
| OCR normalization + multilingual parsing | `backend-api` | With human review gate in mobile |
| Ingredient standardization | `backend-api` | Canonical name + multilingual alias lookup |
| Comparison / overlap / caution rules | `backend-api` | Never embed in mobile |
| AI assistant | `backend-api` route | Safety-oriented, contextual, non-diagnostic |
| Persistence shape | `/supabase/` migrations | Schema migrations are source of truth |
| Risky user-facing copy | Safety review agent | `safety-copy-review` skill |
| Visual design patterns | `v0-nutrisense-ui-design/` | Reference only |

## Cross-cutting

- **Observability**: Structured logs on `backend-api`; never log raw health payloads or PII without explicit policy.
- **Feature flags**: Prefer server/remote config for gradual rollouts. No specific flag system decided yet — document choice before first production deploy.
- **Secrets**: Never commit Supabase service keys, OCR API keys, AI model API keys, or JWT secrets; use environment variables.
- **Environment variables**: See `docs/product/engineering-harness.md` for the full registry.

## Open questions

- [ ] Feature flag system: choose before first production deploy (LaunchDarkly, PostHog, Expo remote config, or env-based).
- [ ] Deployment target for `backend-api`: Railway, Fly.io, Cloud Run, or other. Must be documented before first mobile integration.
- [ ] Supabase Realtime: does the mobile app use Realtime for supplement list sync, or polling?
- [ ] Gemini quota strategy: free tier limit observed at **20 requests/day** for `gemini-2.5-flash` on the current key (RESOURCE_EXHAUSTED 429). Production needs paid tier or careful per-user caching/rate-limit.
- [x] OCR provider: **updated 2026-04-27** — Gemini 2.5 Flash (primary) + Google Cloud Vision API (fallback). See `backend-api/app/services/gemini_extractor.py`.
- [x] AI explanation layer: **decided + implemented** — `POST /v1/ai/explain` and `/v1/ai/explain-preview` in `backend-api/app/api/routes/ai.py`. Provider is **Gemini 2.5 Flash** (not Claude). `max_output_tokens=4096` because the model burns ~1k thinking tokens per call.
- [x] Analysis rules source: **decided** — per-source versioned JSON files (`1.0.0-kdca.json`, `1.0.0-nih.json`, `1.0.0-cns.json`, `1.0.0-mhlw.json`); engine selects via `profiles.reference_source` (default `kdca`).
- [x] Multilingual alias table: **seeded** — `ingredient_aliases` has ~1100 rows across ko/en/ja/zh; matcher reads from DB at startup with fixture fallback.
- [x] Recent state log: **decided + implemented** — Supabase per-session rows (`recent_state_logs` migration `20260427000300`). Passed by AI service to Gemini context.

## References

- Repo conventions: `CLAUDE.md`, `AGENTS.md`
- Pipeline I/O contracts: `docs/product/pipeline-contract.md`
- Execution phases: `docs/product/execution-phases.md`
- Release expectations: `docs/product/release-criteria.md`
- Portfolio decisions: `docs/product/portfolio-log.md`
- Engineering setup: `docs/product/engineering-harness.md`
