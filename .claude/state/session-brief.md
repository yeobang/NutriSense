# Session brief — NUTRISENSE

Update this file with `.claude/state/project-state.json` after every task so the next agent can resume from current state.

## Current Status (2026-05-02)

| Area | Status |
|------|--------|
| Backend API (`backend-api/`) | Phase 2 mostly complete: OCR normalize, DB-backed multilingual catalog matching, deterministic analysis, AI explanation, reports, profile routes, and cloudflared local tunnel are implemented. |
| Mobile (`nutriSenseApp/`) | Phase 3 in progress: scan -> OCR review -> preview analysis -> AI result -> save flow is wired; recent-state capture remains a mobile blocker. |
| Supabase | Core schema/migrations exist; live catalog was enriched to ~158 canonicals and 1100+ aliases. Remaining DB work is verification/formal seed reproducibility, not first-pass schema design. |
| Docs | 2026-05-02 drift cleanup updated system architecture, engine rules, API contracts, pipeline contract, engineering harness, domain model, and i18n notes. |
| QA | Backend unit suite should be re-run before release; previous Claude Code log reported 239 tests passing. |

**Official phase**: Phase 2 `in_progress`; Phase 3 mobile work is partially underway.

---

## Last Completed Work (2026-05-02)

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

1. Complete T5.1/T5.2 outside the repo: choose hosting and issue Gemini paid-tier key.
2. Add 30 real-label OCR corpus cases to `backend-api/tests/fixtures/ocr_corpus/`.
3. Configure mobile Detox or an equivalent Expo E2E harness for T3.4.
4. Finish the remaining 47 KR/JP/CN alias translations after Gemini quota reset, then reload/verify catalog lookup.
5. Decide production backend hosting (B004) and implement recent-state capture screen (B008).

---

## Active Blockers

See `.claude/state/blockers.json` for canonical blocker tracking.

| ID | Severity | Summary |
|----|----------|---------|
| B002 | blocking | Remote/local Supabase migration + seed verification remains to be formally completed. |
| B004 | blocking | Production backend deployment target still undecided. |
| B005 | blocking | Per-source rules exist, but medical review is still required before stable promotion. |
| B006 | non-blocking | Catalog alias coverage improved substantially; 47 translation rows remain from the latest batch and ongoing curation continues. |
| B008 | blocking | Dedicated recent-state capture screen still missing in mobile flow. |
