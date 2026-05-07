# Pre-launch strategy plan

Last updated: 2026-05-04 (post-pivot)

Purpose: define the remaining work before beta/release quality. This document consolidates the launch strategy that was previously spread across `session-brief.md`, `blockers.json`, `engine-rules.md`, `system-architecture.md`, and `release-criteria.md`.

> Post 2026-05-04 pivot: NUTRISENSE is now a wearable-data-first recovery + supplement-stack assistant. Three new tracks (7, 8, 9) cover the wearable / recovery / evidence streams. The original Tracks 1–6 remain valid but are repositioned: Track 4 (OCR quality) is a sub-feature gate, not a release blocker on its own; Track 1–3 still serve the supplement-stack stream.

Status legend:

- `done`: implemented and documented.
- `partial`: some prerequisites exist, but the task is not complete.
- `not_started`: no meaningful implementation found in repo.
- `external`: requires account/provider/product decision outside the repo.

## Goal (post-pivot)

Ship NUTRISENSE first-open with:

1. Apple HealthKit ingestion + per-user baselines + deterministic recovery analyzer,
2. Demographic-aware supplement-stack analysis,
3. Curated, pharmacist-/expert-reviewed Evidence Library backing AI Condition Assistant output,
4. Full "today's read" cycle: HealthKit → Recovery + Stack analysis → Evidence retrieval → AI explanation,
5. OCR sub-feature quality gates backed by real labels (sub-feature, not release blocker),
6. Production-grade backend / API infrastructure,
7. Consistent product documentation across the harness.

## Track 1 — Demographic Data Exposure

Schema already has `profiles.date_of_birth` and `profiles.gender`; Track 1 is complete as of 2026-05-02. Broader accuracy now depends on Track 2 adding age/sex-aware values to the source rules.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T1.1 | Expose `date_of_birth` and `gender` in `ProfileResponse` / `ProfileUpdateRequest` | `done` | HIGH | Implemented in backend profile schema/service/tests on 2026-05-02. |
| T1.2 | Add date-of-birth and gender input to mobile profile setup | `done` | HIGH | `profile-setup.tsx` now collects ISO `date_of_birth`, validates `YYYY-MM-DD`, and supports `prefer_not_to_say` gender. |
| T1.3 | Select thresholds by `(age_band, sex, life_stage, pregnancy)` | `done` | HIGH | Profile context now derives `age`, `age_band`, and `sex`; engine resolution supports demographic, sex, age-band, life-stage, and default fallbacks. Rules still need Track 2 data expansion for broader nutrient coverage. |

## Track 2 — Rules Expansion: 20+ baseline reached

The catalog has grown to ~158 canonicals. Deterministic rules now cover the core nutrient set plus Vitamin A, B-complex nutrients, iodine, selenium, copper, Vitamin E, and Vitamin K2. Vitamin A is represented as `mcg` RAE-equivalent input; folate is represented as `mcg` DFE-equivalent input; Vitamin K2 uses total Vitamin K AI as a proxy because no separate K2 RDA/UL is established. Form-specific conversions remain normalization follow-ups.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T2.1 | Add Vitamin A to all 4 source files | `done` | HIGH | Added to `1.0.0-{kdca,nih,cns,mhlw}.json` with demographic thresholds and alias coverage on 2026-05-02. |
| T2.2 | Add B-complex: B1/B2/B3/B6/Folate/Biotin | `done` | MED | Added to all four source rule files on 2026-05-02. Values remain `provisional_bootstrap` pending B005 medical review. |
| T2.3 | Add Iodine, Selenium, Copper, Vitamin E, Vitamin K2 | `done` | MED | Added to all four source rule files on 2026-05-03. Vitamin K2 uses total Vitamin K AI proxy and no UL. |
| T2.4 | Medical review and promote `provisional_bootstrap` -> `stable` | `external` | LOW | Requires qualified review of KDCA/NIH/CNS/MHLW values before stable release. |

## Track 3 — Cycle E2E Validation

Backend unit coverage is healthy, but persona/product matrix validation is not built yet.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T3.1 | Define 5 demographic personas: KR 30M, KR 65F, JP pregnant, US 25M, CN 17M | `done` | MED | Canonical persona fixture added in `backend-api/tests/fixtures/analysis_matrix.json`. |
| T3.2 | Define 5 golden products: multivitamin, omega-3, B-complex, prenatal, kid vitamin | `done` | MED | Golden product fixture added in `backend-api/tests/fixtures/analysis_matrix.json`. |
| T3.3 | Define expected outputs for 25 persona × product combinations | `done` | MED | Expected status/count/reason-code/warning matrix added for all 25 combinations. |
| T3.4 | Add backend E2E + mobile Detox automation | `partial` | MED | Backend matrix E2E added in `test_analysis_matrix_e2e.py`; mobile Detox harness is not installed/configured yet. |

## Track 4 — OCR Quality Gate

The OCR pipeline has unit tests and inline golden text tests, but not a real-image corpus with metrics.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T4.1 | Build OCR golden corpus: 30 labels + ground truth JSON | `partial` | HIGH | Corpus directory, manifest contract, and schema docs exist; still needs 30 real-label cases. |
| T4.2 | Add OCR regression test with precision/recall metrics | `partial` | HIGH | Regression harness exists and enforces metrics once cases are present; currently skips because corpus is empty. |
| T4.3 | Tune matcher thresholds / prompt from failed corpus cases | `partial` | MED | Prompt and matcher were improved, but no corpus-driven feedback loop can run until real cases are added. |

## Track 5 — Production Infrastructure

Local development works through cloudflared. Production readiness is still open.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T5.1 | Decide backend hosting: Render / Fly.io / Cloud Run | `not_started` | CRITICAL | Docs still list hosting as TBD. |
| T5.2 | Issue Gemini paid-tier key + monitoring | `external` | CRITICAL | Current key observed at 20 requests/day; repo can only document/env-wire the new key after issuance. |
| T5.3 | Replace cloudflared URL with permanent production domain in mobile env | `partial` | CRITICAL | `.env.example` now documents `EXPO_PUBLIC_BACKEND_API_URL`; actual permanent HTTPS domain still depends on T5.1. |
| T5.4 | Add crash/error monitoring: Sentry / Expo EAS Insights | `not_started` | HIGH | Release criteria mentions EAS Insights or equivalent; implementation not found. |
| T5.5 | Security review + RLS verification + dependency vulnerability scan | `partial` | HIGH | Dependency scan artifact added and backend vulnerabilities remediated. Formal RLS/security signoff still pending. |

## Track 6 — Documentation Consistency

This track was the remaining doc/code drift queue from the prior audit.

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T6.1 | Update `pipeline-contract.md` Stage 3 output + service mapping | `done` | MED | Updated to `catalog_id`, localized `name`, and actual `normalization.py` mapping in commit `1487443`. |
| T6.2 | Reflect all live endpoints in `api-contracts.md` | `done` | MED | Added/updated OCR `lang`, analysis preview, reports, profile, Gemini model in commit `1487443`. |
| T6.3 | Add cloudflared/env vars to `engineering-harness.md` | `done` | LOW | Added `GEMINI_API_KEY` and cloudflared local tunnel workflow in commit `1487443`. |

## Track 7 — HealthKit / Wearable Ingestion (NEW post-pivot)

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T7.1 | Move mobile from Expo Go to a development build (EAS Build) so HealthKit can be linked | `not_started` | CRITICAL | Blocker B010. Required for any HealthKit integration. |
| T7.2 | Implement HealthKit permission flow (granted / partial / denied paths) | `not_started` | CRITICAL | Owner: mobile-ui agent. |
| T7.3 | Mobile per-day rollup of HealthKit samples (sleep / RHR / HRV / workouts / respiration) | `not_started` | CRITICAL | Backend never sees per-minute samples. |
| T7.4 | Migrations: `wearable_connections`, `wearable_daily_metrics` + RLS | `not_started` | HIGH | Blocker B011. |
| T7.5 | Backend ingest endpoint `POST /v1/wearable/rollups` + tests | `not_started` | HIGH | Owner: supabase-data + wearable-data-agent. |

## Track 8 — Recovery Analyzer (NEW post-pivot)

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T8.1 | Migrations: `recovery_summaries` + RLS | `not_started` | HIGH | Part of B011. |
| T8.2 | Implement deterministic Recovery Analyzer at `recovery-1.0.0` per `wearable-recovery-spec.md` | `not_started` | CRITICAL | Blocker B012. Per-user baseline (28-day RHR/HRV/sleep, 7-day training-load). |
| T8.3 | Backend route `POST /v1/recovery/analyze` + `GET /v1/recovery/today` + tests | `not_started` | HIGH | Owner: recovery-analysis-agent. |
| T8.4 | Determinism test: same input + same `rules_version` produces identical output | `not_started` | HIGH | Required by release-criteria.md gate #5. |
| T8.5 | Insufficient-data path tests (n_days < 7 returns `insufficient_data` and missing-signals warning) | `not_started` | HIGH | |

## Track 9 — Evidence Library + Pharmacist Review (NEW post-pivot)

| Task | Description | Current status | Priority | Notes |
|---|---|---:|---:|---|
| T9.1 | Migrations: `evidence_cards`, `expert_review_queue`, `expert_review_audit`, `reviewers`, `ai_assistant_sessions` + RLS | `not_started` | HIGH | Part of B011. |
| T9.2 | Identify reviewer pool: minimum 1 pharmacist + 1 clinical nutritionist with KR jurisdiction | `external` | CRITICAL | Blocker B014. |
| T9.3 | Author seed Evidence Library cards: low_hrv, elevated_resting_hr, insufficient_sleep, training_load_increase, caffeine_and_sleep, hydration_and_electrolytes, magnesium_and_sleep, iron_and_endurance | `not_started` | HIGH | Blocker B013. Submitted to review queue. |
| T9.4 | Push seed cards through pharmacist review to `reviewed` | `not_started` | HIGH | Depends on T9.2 + T9.3. |
| T9.5 | Backend Evidence retrieval route: `GET /v1/evidence/cards?topic=...&supplement_id=...` (`reviewed` only) + tests | `not_started` | HIGH | |
| T9.6 | AI Condition Assistant updated to retrieve + cite evidence cards (with evidence_level) | `partial` | HIGH | Existing `/v1/ai/explain` route on Groq + Llama 3.3 70B; needs Evidence retrieval injection. |

## Recommended Sequence (post-pivot)

### This week

1. T7.1 — move to development build (EAS Build) so HealthKit is linkable.
2. T9.2 — start identifying reviewer pool (external).
3. T5.2 — issue Gemini paid-tier key (sub-feature OCR still uses Gemini).
4. T9.3 — start authoring seed Evidence cards (drafts; will need T9.2 to clear review).

### Next week

1. T7.2 + T7.3 — HealthKit permission flow + mobile rollup.
2. T7.4 + T8.1 + T9.1 — wearable / recovery / evidence schema migrations (Blocker B011).
3. T7.5 — backend rollup ingest endpoint.

### Week 3

1. T8.2 + T8.3 + T8.4 + T8.5 — Recovery analyzer + endpoint + determinism tests.
2. T9.5 — Evidence retrieval endpoint.
3. T9.6 — AI Condition Assistant pulls Evidence cards.
4. T5.1 — decide hosting provider.

### Week 4 / Release Candidate

1. T9.4 — push seed cards through review to `reviewed`.
2. T2.4 — medical/safety review for `provisional_bootstrap` → `stable` rules promotion.
3. T5.3-T5.5 — production domain, monitoring, security/RLS/dependency review.
4. T4.1 + T4.2 — OCR sub-feature corpus + regression (parallel; not release-blocking).
5. Full E2E: HealthKit + Recovery + AI + Evidence on a real Apple Watch.

## Immediate Start Recommendation (post-pivot)

Three parallel tracks need to start immediately:

1. **T7.1 (development build)** — without this, no HealthKit, no recovery stream, no first-open. CRITICAL infra unblock.
2. **T9.2 (reviewer pool)** — external; longest lead time. Without reviewers, no `reviewed` Evidence cards, no AI grounding, no first-open.
3. **T5.1 (hosting)** — without this, the cloudflared dev tunnel cannot serve a beta.

T1 (demographic exposure) and T2 (rules expansion) are already largely done from the pre-pivot work and continue to serve the supplement-stack stream.

## References

- Product definition: `docs/product/product-vision.md`
- Rules and engine behavior: `docs/product/engine-rules.md`
- API contract: `docs/product/api-contracts.md`
- Release gate: `docs/product/release-criteria.md`
- Current state: `.claude/state/session-brief.md`
- Blockers: `.claude/state/blockers.json`
