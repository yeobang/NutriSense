# Session brief — NUTRISENSE

Update this file with `.claude/state/project-state.json` after every task so the next agent can resume from current state.

## Current Status (2026-05-04 — POST DIRECTION PIVOT)

> **Direction pivot 2026-05-04.** NUTRISENSE is now a **wearable-data-first recovery + supplement-stack assistant for active users**. The OCR pipeline survives as a sub-feature. See `docs/product/portfolio-log.md` 2026-05-04 entry for the canonical decision and `docs/product/product-vision.md` for the new identity.

| Area | Status |
|------|--------|
| Identity / harness docs | All identity files rewritten on 2026-05-04: CLAUDE.md, AGENTS.md, product-vision.md, plus net-new wearable-recovery-spec.md, evidence-library.md, pharmacist-review.md. Pipeline-contract, system-architecture, ux-principles, release-criteria, execution-phases, engine-rules, agent-team-playbook, i18n-localization, domain-model, api-contracts, pre-launch-strategy-plan all reflect the 3-stream model. |
| Agent harness | 4 new agents added (wearable-data-agent, recovery-analysis-agent, evidence-agent, pharmacist-review-agent). ai-assistant renamed to AI Condition Assistant with expanded context. mobile-ui / project-orchestrator / qa-release rewritten for the post-pivot scope. ocr/parsing/normalization/analysis-engine relabelled as sub-feature stages. |
| Backend API (`backend-api/`) | Pre-pivot work intact: OCR normalize, multilingual catalog matching, deterministic stack analysis, AI explanation (now Groq + Llama 3.3 70B), reports, profile (DOB/gender), per-source rules (kdca/nih/cns/mhlw), cloudflared dev tunnel. **Net-new for first-open**: Wearable rollup ingest, Recovery analyzer, Evidence retrieval, AI assistant card-citation wiring — none implemented yet (B011/B012/B013). |
| Mobile (`nutriSenseApp/`) | Pre-pivot: scan → OCR review → preview → AI result → save flow is wired. **Net-new for first-open**: HealthKit permission UX, Today's recovery / Recovery detail / Evidence card detail screens. Move to development build / EAS Build is required for HealthKit (B010). |
| Supabase | Existing schema intact. **New tables required for first-open** (B011): wearable_connections, wearable_daily_metrics, recovery_summaries, evidence_cards, expert_review_queue, expert_review_audit, reviewers, ai_assistant_sessions. |
| Docs | 2026-05-04 pivot sweep landed across the entire `docs/product/` canon and `.claude/agents/`. Lower-priority drift items remaining: a few service-mapping anchors in pipeline-contract Stage definitions can still be tightened. |
| QA | Backend unit suite should be re-run before any RC; previous Claude Code log reported 284 tests passing post-Groq switch. **New gates required** (`release-criteria.md`, `qa-release.md`): HealthKit permission paths, recovery determinism, Evidence reviewed-only, AI cited-card audit. |

**Official phase**: Phase 2 `in_progress` (post-pivot scope expanded). Phase 3 first-open mobile screens not yet started for HealthKit / recovery / evidence surfaces.

---

## Last Completed Work (2026-05-20)

**2026-05-20 App Store review readiness pass for auth and HealthKit consent**

- `nutriSenseApp/app/login.tsx`: removed dead social-login UI, wired the visible forgot-password action to `supabase.auth.resetPasswordForEmail()`, and kept the screen to actions that actually work in the current build.
- `nutriSenseApp/app/(tabs)/settings.tsx`: replaced hard-coded profile identity with the real signed-in session, changed sign-out to the real auth `signOut()` flow, routed health-profile rows to an existing screen, removed dead support/preferences rows, and sourced the app version from Expo config.
- `nutriSenseApp/app/healthkit-permission.tsx` and `nutriSenseApp/app.json`: tightened HealthKit consent language so it explicitly says raw minute-level Health data stays on-device while per-day summaries may be sent to the backend for recovery analysis.
- Verification: `npx jest __tests__/healthkit-permission.test.tsx __tests__/settings-tab.test.tsx __tests__/login.test.tsx --runInBand` passed. `npx tsc --noEmit` still fails in `nutriSenseApp/lib/healthkit.ts` due to pre-existing query typing issues unrelated to this pass.

---

## Last Completed Work (2026-05-19)

**2026-05-19 Runner persona formalization + harness engineering update**

- Created `docs/product/runner-persona.md`: full persona spec grounded in real feedback from a daily Apple Watch/Garmin user. Documents the 5 unmet needs (Pa:Hr trend, HRR trend, VO2max block attribution, cardiac drift, LT HR), what current apps miss, the supplement ↔ fitness connection angle, and implementation priority table.
- Updated `docs/product/wearable-recovery-spec.md`: added P1 Advanced Fitness Metrics section with Pa:Hr, HRR, VO2max trend, cardiac drift, LT HR signal contracts, computation logic, and new caution codes (`PA_HR_IMPROVING`, `HRR_DECREASED`, `OVERTRAINING_RISK`, etc.).
- Updated `docs/product/evidence-library.md`: added exercise physiology evidence stream with its own topic taxonomy (8 new topic groups), sports scientist review gate (separate from pharmacist), paper source targets, and pattern → card mapping for P1 signals.
- Updated `.claude/agents/evidence-agent.md`: two-stream model documented (supplement/pharmacist + exercise physiology/sports scientist). Clarifies that Stream 2 does not require pharmacist review.
- Updated `docs/product/product-vision.md`: added Premium Differentiation section with gap table, moat analysis, and P1 feature list.
- `reference/` directory: 5 chart images renamed from `Image*.png` to descriptive names based on content.

---

## Last Completed Work (2026-05-13 — previous)

**2026-05-13 UI/UX clarification pass (previous)

**2026-05-13 UI/UX clarification pass**

- Completed the requested 5-step UI/UX pass with one commit per step after the B020/B021 baseline commit.
- Home now has an explicit "today's check" card that answers body state, possible explanation, supplement stack status, next check, and safe reference-only framing.
- Health history now has top-level summary stats, timeline-style recovery/recent-state rows, Korean labels, and common loading/error states.
- Supplements now has stack summary stats, adherence count, analysis entry, Korean metadata labels, and a reusable empty/error state surface.
- Recent-state capture and visible Korean product copy were repaired so health copy is readable and avoids diagnosis/treatment framing.
- Verification: mobile `npx tsc --noEmit` clean; `git diff --check` clean for touched UI files.

**2026-05-13 B021 wearable source merge + sync visibility partial**

- Backend recovery analyzer now dedupes same-day `wearable_daily_metrics` rows deterministically: more complete signal row wins, then source priority `apple_health > garmin > apple_health_export_xml`.
- Mobile Health history now reads `wearable_connections` and surfaces sync status, `last_error`, stale >24h state, and recent no-wear days when `wearable_daily_metrics` has no row for a recent date.
- Verification: backend `.venv` pytest `tests/test_recovery_service.py` = 19 passed; mobile `npx tsc --noEmit` clean.
- B021 remains open only for the in-app Apple Health `export.xml` import flow; that needs a separate file-picker + large XML parse/upload design.

**2026-05-13 B020 health history + supplement adherence depth**

- Supabase B020 migrations added supplement metadata fields (`brand`, `sku`, `batch_number`, `time_of_day`, `with_food`, `every_other_day`, `label_image_path`), a user-owned `supplement_adherence_logs` daily intake ledger with RLS, and an owner update policy for `recent_state_logs`.
- Backend `POST /v1/supplements/log` schema/service/RPC now accepts and hashes the new metadata and copies the original OCR label image path from `ocr_sessions` when a scanned product is saved.
- Mobile added `health-history` for 90-day recovery, recent-state, and wearable trend visibility; past recent-state rows can be reopened for editing; Supplements tab now shows today taken count and per-supplement taken toggles backed by `supplement_adherence_logs`.
- Verification: backend `.venv` pytest `tests/test_supplement_service.py tests/test_routes_account.py` = 31 passed; mobile `npx tsc --noEmit` clean; live `supabase db push --linked --include-all` applied both B020 migrations; `scripts/verify-supabase-state.py` passed 55/55 checks.
- B020 moved to resolved. Open blockers now 7: B004, B005, B010, B014, B021, B022, B023.

**2026-05-13 Push notification scheduler (B019 follow-up)**

- `backend-api/app/services/notification_scheduler.py` — `Candidate`/`TopicResult` dataclasses, `_is_in_quiet_hours()` (wrap-midnight, unknown-TZ-→-UTC fallback, empty-window handling), three triggers + `run_scheduler()` that bulk-loads prefs, applies topic-enabled + quiet-hours gates, calls `send_to_user()`, returns aggregated JSON summary `{scanned, eligible, sent, failed, skipped_disabled, skipped_quiet}` per topic. Never raises on per-user failure.
- Triggers shipped: `daily_intake_reminder` (every opted-in user), `sync_status` (wearable_connections.last_synced_at older than 24h, grace period for brand-new connections), `caution_alert` (3-day strained recovery_summaries streak ending today, no calendar gaps).
- `backend-api/scripts/run_notification_scheduler.py` CLI: `--topics`, `--dry-run`, `--as-of` flags. Verified live: dry-run against linked Supabase returns 0 candidates as expected (no users yet).
- `requirements.txt` now pins `tzdata==2025.2` so quiet-hours TZ resolution is deterministic on Windows + slim Docker.
- 26 new pytest cases. Backend pytest 426/426, 21 skipped (was 400/400).
- `docs/product/notification-scheduler.md` documents trigger rules, output JSON, quiet-hours semantics, the three cron-mechanism options (GH Actions sample), gotchas (no idempotency ledger yet, double-run = double-push, etc.).
- Open follow-ups: per-send audit ledger; receipt polling; `weekly_insights` + `streak` triggers; internal HTTP route for pg_cron+http; APNs/FCM key registration for production push delivery.

**2026-05-06 Portfolio Curator harness**

- Added `docs/harness/portfolio-curator.md` as the shared playbook for turning implementation evidence into Korean portfolio-ready material.
- Added `.claude/agents/portfolio-curator.md` and wired the role into `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CODEX.md`, `docs/product/harness-multi-tool.md`, `.claude/agents/project-orchestrator.md`, `.claude/agents/portfolio-ops.md`, and `.gemini/agents/README.md`.
- Added `docs/portfolio/README.md`, `development-journal.md`, `idea-bank.md`, `technology-map.md`, and `case-study-outline.md`.
- Logged the harness decision in `docs/product/portfolio-log.md`. Existing `portfolio-log.md` remains the factual audit log; `docs/portfolio/*` is now the reusable portfolio source-material layer.

**2026-05-06 Portfolio log migration**

- Migrated the historical `docs/product/portfolio-log.md` entries into the new Portfolio Curator structure.
- `development-journal.md` now summarizes the full 2026-04-11 to 2026-05-06 development arc by major product/harness/technical milestones.
- `idea-bank.md`, `technology-map.md`, and `case-study-outline.md` now contain reusable Korean portfolio material grounded in the existing log.
- Added a new `docs/product/portfolio-log.md` entry for the migration itself.

**T1.1 backend profile demographics exposure**

- `GET /v1/profile` and `PUT /v1/profile` now expose/update `date_of_birth` and `gender`.
- `ProfileResponse` and `ProfileUpdateRequest` validate `date_of_birth` as ISO date and `gender` as `male | female | other | prefer_not_to_say`.
- `docs/product/pre-launch-strategy-plan.md` marks T1.1 as done. Next Track 1 step is T1.2 mobile DOB/gender input cleanup.

**T1.2 mobile DOB/gender input cleanup**

- `profile-setup.tsx` now collects `date_of_birth` as `YYYY-MM-DD`, validates it before save, and persists it instead of nulling DOB from an age field.
- Gender choices now include `prefer_not_to_say` and all four supported UI languages have DOB/gender copy.
- `docs/product/pre-launch-strategy-plan.md` marks T1.2 as done. Next Track 1 step is T1.3 age/sex threshold selection in analysis.

**T1.3 demographic threshold selection path**

- `analysis_service` now derives `age`, `age_band`, and `sex` from profile `date_of_birth`/`gender`.
- The analysis engine now resolves thresholds in this order: `per_demographic`, `per_sex`, `per_age_band`, `per_life_stage`, then top-level `value`.
- `docs/product/pre-launch-strategy-plan.md` marks Track 1 complete. Next strategic repo task is T4.1 OCR corpus or T2.1 Vitamin A rules; T5.2 Gemini paid-tier key remains external.

**T2.1 Vitamin A rules across source files**

- Added `vitamin_a` to `1.0.0-{kdca,nih,cns,mhlw}.json` with aliases, duplicate grouping, `mcg` RAE-equivalent thresholds, and demographic-aware adult/teen/senior sex splits where source values differ.
- Engine tests now expect 9 covered nutrients and verify Vitamin A matching, UL classification, and sex-specific threshold behavior.
- `docs/product/pre-launch-strategy-plan.md` marks T2.1 done. Remaining Track 2 work starts at T2.2 B-complex; Vitamin A IU/form-specific conversion remains a normalization follow-up.

**T2.2 B-complex rules across source files**

- Added Vitamin B1, B2, B3, B6, Folate, and Biotin to `1.0.0-{kdca,nih,cns,mhlw}.json`.
- Rule coverage is now 15 nutrients across all four sources. Tests verify B-complex aliases, niacin UL behavior, biotin no-UL behavior, and source-file presence.
- Values remain `provisional_bootstrap`; B005 medical review is still required before any `stable` promotion. Folate DFE and niacin form-specific handling remain normalization/safety follow-ups.

**T2.3 remaining 20+ baseline rules**

- Added Iodine, Selenium, Copper, Vitamin E, and Vitamin K2 to `1.0.0-{kdca,nih,cns,mhlw}.json`.
- Rule coverage is now 20 nutrients across all four sources. Tests verify T2.3 aliases, iodine UL behavior, and source-file presence.
- Vitamin K2 uses total Vitamin K AI as a proxy because no separate K2 RDA/UL is established. All source files remain `provisional_bootstrap`; B005 medical review is still required before stable promotion.

**T3 backend launch matrix validation**

- Added `backend-api/tests/fixtures/analysis_matrix.json` with 5 personas, 5 golden product cases, and 25 expected outputs.
- Added `backend-api/tests/test_analysis_matrix_e2e.py` to assert overall status, summary counts, reason codes, and warnings for every persona/product combination.
- T3.1-T3.3 are done; T3.4 is backend-complete but remains partial because mobile Detox is not configured in `nutriSenseApp`.

**T4 OCR corpus harness**

- Added `backend-api/tests/fixtures/ocr_corpus/` with corpus README and `corpus_manifest.json`.
- Added `backend-api/tests/test_ocr_corpus_regression.py` to validate the manifest and enforce precision/recall once real label cases are present.
- T4.1/T4.2 remain partial because the 30 real-label raw OCR + ground truth cases are not available in-repo yet.

**T5 dependency/security readiness pass**

- Ran backend `pip-audit` and mobile `npm audit --audit-level=high`.
- Upgraded backend vulnerable dependencies in `requirements.txt`; post-fix backend `pip-audit` reports no known vulnerabilities.
- Mobile audit reports only moderate Expo transitive issues; `npm audit fix --force` would downgrade Expo 54 to 49, so it was not applied.
- Env examples now document `GEMINI_API_KEY` and `EXPO_PUBLIC_BACKEND_API_URL`. T5.1/T5.2/T5.3 actual production deployment/domain/key remain external decisions.

---

**Catalog/OCR/doc drift cleanup and push prep**

- Phase 2 KR/JP/CN translation batch added 237 `ingredient_aliases` rows in Supabase, bringing the log from 891 to 1128 aliases. 47 canonicals remain for the next quota reset.
- Gemini free-tier quota on the current key was observed as 20 requests/day for `gemini-2.5-flash`; production needs paid quota or caching/rate limits.
- `gemini_extractor.py::_PROMPT` now includes a curated canonical hint list plus excipient/nutrition-facts denylist.
- Doc/code drift audit patches landed in:
  - `docs/product/system-architecture.md`
  - `docs/product/engine-rules.md`
  - `docs/product/api-contracts.md`
  - `docs/product/pipeline-contract.md`
  - `docs/product/engineering-harness.md`
  - `docs/product/domain-model.md`
  - `docs/product/i18n-localization.md`
- API docs now use actual request/response fields: `lang`, `catalog_id`, localized `name`, `gemini-2.5-flash`, `/v1/analysis/preview`, `/v1/reports/*`, and `/v1/profile`.
- Added `docs/product/pre-launch-strategy-plan.md` as the canonical Tracks 1-6 launch plan with implementation status and 4-week execution order.

---

## Next Work

1. Complete B010 with a real iOS dev build: run the native HealthKit path on device, replace the remaining stub assumptions in `nutriSenseApp/lib/healthkit.ts`, and fix the current TypeScript query-option mismatch there.
2. Run a device/simulator visual QA pass on login, settings, and HealthKit permission screens to confirm the cleaned consent/auth copy still fits on smaller iPhones.
3. During future meaningful development work, update both `docs/product/portfolio-log.md` and the relevant `docs/portfolio/*` file when the implementation has reusable portfolio value.
4. Decide production backend hosting (B004) and cut `EXPO_PUBLIC_BACKEND_API_URL` over from the quick tunnel.
5. Secure reviewer pool / compensation decision for B014 so B005 rules and evidence cards can be formally reviewed.
6. Finish B021's remaining import scope: design an in-app Apple Health `export.xml` flow with file picker, large XML parse/upload strategy, and user feedback for long-running imports.
7. Add 30 real-label OCR corpus cases to `backend-api/tests/fixtures/ocr_corpus/` and configure mobile Detox or equivalent Expo E2E harness for T3.4.

---

## Active Blockers

See `.claude/state/blockers.json` for canonical blocker tracking.

| ID | Severity | Summary |
|----|----------|---------|
| B004 | blocking | Production backend deployment target still undecided. |
| B005 | blocking | Per-source rules exist, but medical review is still required before stable promotion. |
| B010 | blocking | Apple HealthKit native integration still needs dev-client/native package/EAS iOS build and real HealthKit call. |
| B014 | blocking | Pharmacist / expert reviewer pool not yet identified. |
| B021 | non_blocking_for_mvp | In-app Apple Health `export.xml` import flow remains CLI-only; source dedupe and sync/no-wear visibility shipped 2026-05-13. |
| B022 | non_blocking_for_mvp | Goals are cosmetic and do not yet drive analyzer/evidence/AI focus. |
| B023 | non_blocking_for_mvp | Deferred commercial / multi-user / subscription / ops surfaces. |
