# Pre-launch strategy plan

Last updated: 2026-05-02

Purpose: define the remaining work before beta/release quality. This document consolidates the launch strategy that was previously spread across `session-brief.md`, `blockers.json`, `engine-rules.md`, `system-architecture.md`, and `release-criteria.md`.

Status legend:

- `done`: implemented and documented.
- `partial`: some prerequisites exist, but the task is not complete.
- `not_started`: no meaningful implementation found in repo.
- `external`: requires account/provider/product decision outside the repo.

## Goal

Ship NUTRISENSE with:

1. demographic-aware intake analysis,
2. full scan -> OCR review -> analysis -> AI explanation -> save validation,
3. OCR quality gates backed by real labels,
4. production-grade backend/API infrastructure,
5. consistent product documentation.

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

## Recommended Sequence

### This week

1. T1.1 — expose `date_of_birth` and `gender` in backend profile API.
2. T1.2 — fix mobile profile setup to collect real DOB and valid gender.
3. T1.3 — thread age/sex into analysis threshold selection.
4. T5.2 — issue Gemini paid-tier key and update environment secrets.
5. T4.1 — start OCR corpus with real labels and ground truth JSON.

### Next week

1. T4.2 — add OCR regression metrics.
2. T3.1-T3.3 — define personas, golden products, and expected outputs.
3. T5.1 — decide hosting provider.

### Week 3

1. T3.4 — add backend matrix E2E and mobile Detox automation.
2. T5.3-T5.5 — production domain, monitoring, security/RLS/dependency review.

### Week 4 / Release Candidate

1. T2.4 — medical/safety review and stable promotion decision.
2. T6 — final documentation sweep.
3. Full E2E: real labels, all supported languages, all core personas.

## Immediate Start Recommendation

Start with T1.1 + T1.2 + T1.3. Without demographic exposure and engine integration, analysis remains primarily life-stage based and cannot deliver the product's core promise of accurate personalized intake guidance.

In parallel, complete T5.2 outside the repo: the current Gemini free-tier limit is not enough for even a small beta.

## References

- Product definition: `docs/product/product-vision.md`
- Rules and engine behavior: `docs/product/engine-rules.md`
- API contract: `docs/product/api-contracts.md`
- Release gate: `docs/product/release-criteria.md`
- Current state: `.claude/state/session-brief.md`
- Blockers: `.claude/state/blockers.json`
