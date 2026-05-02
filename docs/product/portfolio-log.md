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

### 2026-05-03 — T5 dependency scan and env readiness pass

- **Decision**: Run dependency vulnerability scans and remediate backend findings before production hosting work.
- **Rationale**: `pip-audit` found vulnerable backend packages; upgrading FastAPI/Starlette, python-dotenv, python-jose, pytest, and pytest-asyncio cleared the backend audit while the full backend suite still passes. Mobile `npm audit --audit-level=high` exits cleanly, with only moderate Expo transitive findings whose suggested fix is a breaking Expo downgrade. Env examples now expose the required Gemini and backend URL placeholders.
- **Owner**: Codex
- **Links**: `backend-api/requirements.txt`, `backend-api/.env.example`, `nutriSenseApp/.env.example`, `docs/product/security-scan-2026-05-03.md`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T4 OCR corpus harness added

- **Decision**: Add the OCR golden corpus manifest contract and regression harness before real labels are available.
- **Rationale**: T4 cannot be completed without 30 real label cases, but the repo now has the required directory contract and a pytest harness that validates corpus shape and enforces precision/recall once cases are added. This turns the remaining OCR work into data collection plus ground-truth review instead of new test infrastructure.
- **Owner**: Codex
- **Links**: `backend-api/tests/fixtures/ocr_corpus/README.md`, `backend-api/tests/fixtures/ocr_corpus/corpus_manifest.json`, `backend-api/tests/test_ocr_corpus_regression.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T3 backend analysis matrix added

- **Decision**: Add a canonical 5 persona x 5 product backend validation matrix.
- **Rationale**: Launch validation needs more than isolated unit tests. The new fixture locks expected deterministic outputs for KR 30M, KR 65F, JP pregnant adult, US 25M, and CN 17M across multivitamin, omega-3/high-D, high-niacin B-complex, prenatal, and kid-vitamin cases. Backend T3 is covered; mobile Detox remains a separate harness gap.
- **Owner**: Codex
- **Links**: `backend-api/tests/fixtures/analysis_matrix.json`, `backend-api/tests/test_analysis_matrix_e2e.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T2.3 20+ rules baseline completed

- **Decision**: Add Iodine, Selenium, Copper, Vitamin E, and Vitamin K2 to all four deterministic rule sources.
- **Rationale**: These nutrients were the remaining Track 2 launch-priority rules after Vitamin A and B-complex. Coverage is now 20 nutrients across KDCA/NIH/CNS/MHLW. Vitamin K2 uses total Vitamin K AI as a proxy because no separate K2 RDA/UL is established; all files remain `provisional_bootstrap` pending B005 medical review.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T2.2 B-complex rules added

- **Decision**: Add Vitamin B1, B2, B3, B6, Folate, and Biotin to all four deterministic rule sources.
- **Rationale**: B-complex ingredients are common on supplement labels and already exist in catalog/aliases, but they were previously unclassifiable by the deterministic engine. The new entries keep the ruleset source-parallel across KDCA/NIH/CNS/MHLW and preserve `provisional_bootstrap` status until B005 medical review. Folate DFE and niacin form-specific handling remain normalization/safety follow-ups.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T2.1 Vitamin A rules added

- **Decision**: Add Vitamin A to all four deterministic rule sources: KDCA, NIH, CNS, and MHLW.
- **Rationale**: Vitamin A already existed in the catalog and alias set but was not classifiable by the rules engine. The new rules use `mcg` RAE-equivalent thresholds with demographic-aware sex/life-stage splits where source tables differ. IU conversion remains out of scope for this task because conversion depends on whether the label source is retinol, retinyl ester, supplemental beta-carotene, or dietary carotenoid.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T1.3 demographic threshold selection path

- **Decision**: Thread demographic context into analysis and add age/sex-aware threshold resolution.
- **Rationale**: T1.1/T1.2 made `date_of_birth` and `gender` available; the engine now derives `age`, `age_band`, and `sex` and can prefer `per_demographic`, `per_sex`, and `per_age_band` threshold values before falling back to existing `per_life_stage` values. Existing rules remain compatible, and Track 2 can now add richer demographic data without changing engine control flow.
- **Owner**: Codex
- **Links**: `backend-api/app/services/analysis_service.py`, `backend-api/app/analysis/engine.py`, `backend-api/tests/test_analysis_engine.py`, `backend-api/tests/test_analysis_service.py`.

### 2026-05-02 — T1.2 mobile DOB and gender capture fixed

- **Decision**: Replace profile setup age capture with validated `date_of_birth` entry and add `prefer_not_to_say` to gender choices.
- **Rationale**: The prior mobile flow collected age but wrote `date_of_birth = null`, so demographic-aware analysis had no durable age input. T1.3 needs a real DOB plus gender value in `profiles` before age/sex threshold selection can be implemented.
- **Owner**: Codex
- **Links**: `nutriSenseApp/app/profile-setup.tsx`, `nutriSenseApp/constants/translations.ts`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T1.1 profile demographics exposed in backend API

- **Decision**: Expose `date_of_birth` and `gender` through `GET/PUT /v1/profile`.
- **Rationale**: The database already had these columns, but the FastAPI profile schema/service omitted them. Demographic-aware threshold selection in T1.3 depends on these fields being available through the backend contract before mobile fixes and engine wiring.
- **Owner**: Codex
- **Links**: `backend-api/app/schemas/profile.py`, `backend-api/app/services/profile_service.py`, `backend-api/tests/test_routes_profile.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — Pre-launch strategy plan consolidated

- **Decision**: Add `docs/product/pre-launch-strategy-plan.md` as the canonical launch-readiness plan for Tracks 1-6.
- **Rationale**: The remaining release work was spread across state files, blockers, system architecture, engine rules, and release criteria. The new plan marks each task as `done`, `partial`, `not_started`, or `external`, and preserves the recommended 4-week execution order. Current analysis shows Track 6 is done, while Tracks 1-5 still contain product and infrastructure blockers.
- **Owner**: Codex
- **Links**: `docs/product/pre-launch-strategy-plan.md`, `docs/product/release-criteria.md`, `.claude/state/session-brief.md`, `.claude/state/project-state.json`.

### 2026-05-02 — Contract drift cleanup + state refresh

- **Decision**: Finish the remaining doc/code drift cleanup from the Claude Code audit and prepare the accumulated OCR/catalog/backend/mobile fixes for git push.
- **Rationale**: `api-contracts.md`, `pipeline-contract.md`, `engineering-harness.md`, `domain-model.md`, and `i18n-localization.md` still described stale fields/providers/files (`language_hint`, `canonical_ingredient_id`, `canonical_name_ko`, Claude model env vars, and non-existent parsing/normalization service files). These now match the implemented API: `lang`, `catalog_id`, localized `name`, Gemini 2.5 Flash, `/v1/analysis/preview`, `/v1/reports/*`, and `/v1/profile`.
- **Owner**: Codex
- **Links**: `docs/product/api-contracts.md`, `docs/product/pipeline-contract.md`, `docs/product/engineering-harness.md`, `docs/product/domain-model.md`, `.claude/state/session-brief.md`, `.claude/state/project-state.json`, `.claude/state/blockers.json`.

### 2026-05-02 — Phase 2/3: KR/JP/CN translations + OCR prompt hint list

- **Phase 2 (translations)**: Gemini batch-translated canonicals lacking ko/ja/zh aliases. Free-tier daily quota (20 RPD on `gemini-2.5-flash`) hit after 80 of 127 — 47 remain for next-day batch. Added 237 alias rows (`ingredient_aliases` 891 -> 1128). All upserted with conflict guard.
- **Phase 3 (prompt hints)**: Added curated canonical-name hint list and excipient denylist to `gemini_extractor.py::_PROMPT`. Aim: nudge the VLM toward catalog-canonical surface forms and skip filler/nutrition-fact lines that pollute downstream analysis. Token cost neutral; output quality should improve, especially for ambiguous label layouts.
- **Gemini quota note**: free tier on this key is **20 requests/day** for 2.5-flash (input modality unimportant). Production needs paid tier or aggressive client-side caching.
- **Verified**: 239 unit tests pass post-prompt change.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`, `ingredient_aliases` table.

### 2026-05-02 — Doc/code drift audit + system-architecture refresh

- **Decision**: Subagent-driven audit of `docs/product/*.md` against current code; high-severity drifts patched in `system-architecture.md` and `engine-rules.md`. Lower-severity drifts (api-contracts, pipeline-contract internals) tracked as TODO in the new launch task queue.
- **What was wrong**: docs claimed AI route, ingredient_aliases table, recent_state_logs migration, and KDCA rules decision were all "not yet" / "open question" — every one of them is shipped. Doc said `gemini-2.5-flash` model_version examples were `claude-sonnet-4-6`. Open question on "AI provider" was decided 4+ days ago. Rules described as single `1.0.0.json` while code uses `1.0.0-{kdca,nih,cns,mhlw}.json`.
- **Patched**:
  - `system-architecture.md` "Current implementation maturity": rewritten to reflect 2026-05-02 state (158 canonicals, 1100+ aliases, AI routes live, per-source rules, cloudflared dev tunnel).
  - `system-architecture.md` "Open questions": closed 4 questions (OCR provider, AI layer, rules source, alias seed) and added the Gemini-quota production concern.
  - `engine-rules.md` "Reference values": replaced single-file model with per-source description + per-profile override; added catalog-vs-rules gap callout (158 canonicals vs 8 rules-covered nutrients).
  - `engine-rules.md` "Open/decided questions": closed reference-source decision; added rules-set expansion as a launch blocker.
- **Owner**: Claude Code
- **Links**: `docs/product/system-architecture.md`, `docs/product/engine-rules.md`.

### 2026-05-02 — DSLD-driven catalog enrichment (Phase 1, English)

- **Decision**: Public NIH DSLD API mined for English supplement ingredient names; matcher-driven mapping to existing canonicals + frequency-gated promotion of new canonicals. No LLM tokens used (pure HTTP + Supabase INSERT).
- **Method**:
  1. Pulled ~580 unique products across 29 search terms (multivitamin, omega, B complex, etc.) from `https://api.ods.od.nih.gov/dsld/v9/search-filter`.
  2. For each ingredient string, ran our existing `match_catalog(name, lang="en")` matcher: matched names became new aliases for that canonical; unmatched names accumulated frequency counts.
  3. Names with freq >= 5 promoted to new `supplements_catalog` rows + initial English alias (excluding excipients/fillers/marketing strings via keyword denylist).
  4. Hand-pruned 20 obviously-wrong canonicals the heuristic let through (label headers like "Contains <2% of:", carriers like "Corn Oil", excipients like "Talc").
- **Net effect**:
  - `supplements_catalog`: 39 -> **158** (+119)
  - `ingredient_aliases`: 513 -> **891** (+378)
  - Matcher lookup keys: 530 -> ~890. Coverage of real supplement labels jumps substantially.
- **Notable additions**: L-Carnitine, L-Tryptophan, L-Cysteine, N-Acetyl L-Cysteine, Alpha Lipoic Acid, Resveratrol, Bioperine, Chondroitin Sulfate, Ginkgo biloba, Inulin, Rutin, Boron Glycinate, Eleutherococcus senticosus, Streptococcus thermophilus, PABA, Stevia, plus various amino acids and herbal extracts.
- **Tradeoffs**:
  - New canonicals are EN-only (no KR/JP/CN aliases yet — that's Phase 2 with LLM-assisted batch translation, ~$1).
  - `category` and `unit` left null on auto-promoted rows; needs human curator pass before they affect dosing analysis.
  - Some carriers/excipients still slipped through despite the denylist (e.g., "Modified Cellulose" was caught, "Beet root juice pdr." was not).
- **Verification**: 239 unit tests pass; matcher cache reload confirms new lookup size.
- **Owner**: Claude Code
- **Links**: `supabase` tables `supplements_catalog`, `ingredient_aliases` (content-only seed, no migration file).

### 2026-05-02 — Localized canonical names: per-language display in OCR response

- **Decision**: Canonical ingredient names now render in the user's language (en / ko / ja / zh). Korean users see "비타민 C", Japanese see "ビタミンC", Chinese see "维生素C", English stays "Vitamin C". Same for all 39 catalog entries.
- **Why**: After the catalog seed shipped, matching was correct but every user got the English canonical regardless of UI language — defeating half the point of multilingual aliases.
- **Where**:
  - `app/services/normalization.py` — added `LOCALIZED_NAMES` dict (39 canonicals × 4 langs, 156 entries) plus `localize_canonical_name(canonical_en, lang)`. `match_catalog(name, lang="en")` now returns the localized canonical.
  - `app/services/ocr_service.py` — `_catalog_fields(name, lang)` and `normalize_ocr_session(..., lang="en")` thread the language through.
  - `app/api/routes/ocr.py` — chooses `lang` in priority order: request body → `profile.preferred_language` → `"en"`. Profile fetch failure is non-fatal, falls back silently.
  - `app/models/ocr.py` — `OCRNormalizeRequest.lang` optional field, validates to `en|ko|ja|zh` (unknown values silently downgrade to default rather than 422-ing).
  - `nutriSenseApp/lib/backend-api.ts` — `normalizeOcrSession` body type extended with `lang`.
  - `nutriSenseApp/app/ocr-review.tsx` — passes `language` from `useLanguage()` on every OCR call.
  - `tests/test_routes_ocr.py` — `test_service_called_with_correct_args` updated for the new kwarg.
- **Storage decision (no schema change)**: `LOCALIZED_NAMES` lives in code, not as a JSONB column on `supplements_catalog`. With 39 canonicals and a stable list it fits easily; revisiting if the catalog grows past a few hundred entries or if non-developers need to edit the names.
- **Verification (live e2e via cloudflared, real Nordic Naturals image)**:
  - lang=en → `Omega-3`
  - lang=ko → `오메가-3`
  - lang=ja → `オメガ3`
  - lang=zh → `欧米伽-3`
  - lang unset → server falls back through profile.preferred_language to `en`
  - 239 unit tests pass; mobile `tsc --noEmit` clean.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/normalization.py`, `backend-api/app/services/ocr_service.py`, `backend-api/app/api/routes/ocr.py`, `backend-api/app/models/ocr.py`, `nutriSenseApp/lib/backend-api.ts`, `nutriSenseApp/app/ocr-review.tsx`

### 2026-05-01 — Ingredient catalog seed: +8 canonicals, +392 multilingual aliases

- **Decision**: Direct service_role seed of `supplements_catalog` and `ingredient_aliases` to close the coverage gaps the matcher exposed once it was wired to the DB. No code change — content only.
- **Phase A (existing canonicals, 0 aliases each before)**: added 4-language alias rows for Biotin, Coenzyme Q10, Folate, Iodine, Melatonin, Potassium, Probiotics, Selenium, Vitamin A, Vitamin B1, Vitamin B2, Vitamin B3, Vitamin B6, Vitamin E, Vitamin K2.
- **Phase B (brand-new canonicals)**: inserted catalog rows + 4-language aliases for Copper, Manganese, Chromium, Molybdenum, Lutein, Lycopene, Glucosamine, Curcumin.
- **Net effect**: `supplements_catalog` 31 -> 39, `ingredient_aliases` 121 -> 513 (+392). Live matcher lookup grew 189 -> 530 entries.
- **Verified**: 30/30 sample names (mix of EN/KO scientific + brand-style strings) now resolve at conf=1.0 against canonical names — Niacin -> Vitamin B3, Riboflavin -> Vitamin B2, 유산균 -> Probiotics, 강황 -> Curcumin, 베타카로틴 -> Vitamin A, etc. 239 unit tests still pass.
- **Idempotent seeder**: the script de-duped against existing `(canonical_id, lang, alias_text)` rows so it's safe to re-run when more aliases are curated.
- **Owner**: Claude Code
- **Links**: `supabase` tables `supplements_catalog`, `ingredient_aliases` (no migration file — content seeded directly via service_role).

### 2026-05-01 — Ingredient normalization: DB-backed matcher, stricter threshold, canonical names

- **Decision**: After user reported "translation isn't happening, every ingredient is just labelled '포함'", overhauled the catalog matcher in `app/services/normalization.py`.
- **Findings (severity ordered)**:
  1. **Production matcher used the 8-entry `CATALOG_FIXTURE` instead of the live DB.** The Supabase project has 31 `supplements_catalog` rows + 121 `ingredient_aliases` rows seeded for ko/en/ja/zh — none of it was reachable from the OCR pipeline. Comment said "in production aliases come from the table"; reality was test fixture only.
  2. **Fuzzy threshold of 0.60 was catastrophically lenient.** rapidfuzz WRatio scores partial token overlap generously, so with the tiny fixture every unrelated ingredient still scored 0.60–0.72 against *something* and got mis-classified: Niacin → Vitamin D, Riboflavin → Zinc, Selenium / Copper / Manganese / Chromium / Molybdenum → Magnesium, Pantothenic Acid → Omega-3, Lactobacillus acidophilus → Vitamin C, 유산균 → Omega-3. This is what made downstream analysis output nonsense.
  3. **Response carried the raw OCR text as `name`.** Even when the matcher fired correctly, the response replayed the OCR string ("Total Omega-3s", "EPA (Eicosapentaenoic Acid)", "비타민 D3 (콜레칼시페롤)") instead of the canonical catalog name, so the UI never showed the resolved/translated form.
  4. **Parenthetical scientific names blocked obvious matches.** "EPA (Eicosapentaenoic Acid)" only fuzzy-matched at 0.875 — below the new strict threshold — even though "EPA" alone is a curated alias for Omega-3.
- **Fixes**:
  - `_get_lookup()` now lazy-loads from `supplements_catalog` + `ingredient_aliases` (alias_text -> (id, canonical_name)). Falls back to `CATALOG_FIXTURE` on DB failure. `reload_catalog_lookup()` exposed for cache invalidation.
  - `_FUZZY_MATCH_THRESHOLD` raised 0.60 -> 0.88. WRatio false positives effectively disappear above 0.85; verbatim alias matches still take the 1.0 fast-path.
  - `match_catalog` signature changed to `(catalog_id, confidence, canonical_name)` — 3-tuple. Callers in `ocr_service._catalog_fields` and `normalization._append_ingredient` updated to use canonical_name. Tests updated accordingly.
  - `_strip_parentheticals` fallback: if the literal OCR string fuzzy-matches below threshold, strip "(...)" suffixes and try again. Recovers EPA/DHA/콜레칼시페롤-style labels that were one step short of an exact alias hit.
  - `tests/conftest.py` now autouse-pins the matcher to `_build_lookup_from_fixture()` so unit tests stay deterministic and offline.
- **Verification (live label, Nordic Naturals Omega-3)**:
  - Before: `Total Omega-3s` -> raw, `EPA (Eicosapentaenoic Acid)` -> mismatch to Vitamin C 0.65 conf, `DHA (...)` -> same, threshold 0.60 surfaced wrong matches.
  - After: `Total Omega-3s` -> Omega-3 (0.90), `EPA (Eicosapentaenoic Acid)` -> Omega-3 (1.00 via stripped alias), `DHA (...)` -> Omega-3 (1.00). `Total Fat` correctly stays unmatched (it's a nutrition fact, not a supplement).
  - 239 unit tests pass; live e2e through cloudflared returns canonical names end-to-end.
- **Known gaps (data, not code)**: Korean alias `프로바이오틱스` and `유산균` aren't in `ingredient_aliases` yet. Same for Copper / Manganese / Chromium / Molybdenum / Lutein / Lycopene / Glucosamine / Curcumin. Adding these is a content task, not a code change.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/normalization.py`, `backend-api/app/services/ocr_service.py`, `backend-api/tests/test_normalization.py`, `backend-api/tests/conftest.py`

### 2026-05-01 — Pre-launch audit: profile/AI/report 500s eliminated

- **Decision**: Per launch-readiness request, ran an exhaustive audit (auth gating, cross-user RLS isolation, full pipeline OCR -> log -> run -> AI explain -> consultation report, validation edges, secrets/URL hygiene). Found four additional 500-class regressions and fixed them. Backend now passes 239 pytests + the full e2e probe (auth, RLS, pipeline, reports). Mobile passes tsc with 0 errors and eslint with 0 errors.
- **Findings & fixes**:
  1. `app/services/profile_service.py:get_profile` — used `.single()` so a fresh signup with no profile row got 500 "Failed to fetch profile" instead of 404. Switched to `.maybe_single()` and a None-aware check. Without this fix, every brand-new user would crash on the home screen before they ever reached profile-setup.
  2. `app/services/ai_service.py:explain_analysis` — selected non-existent column `result_id` from `analysis_runs` (the result is found via `analysis_results.analysis_run_id`, not via a FK on the run). Removed the column and switched to `.maybe_single()`.
  3. `app/services/report_service.py` (read path) — selected non-existent column `rules_version` from `analysis_results` (`rules_version` is on `analysis_runs`; the schema migration explicitly leaves it un-denormalised). Every `POST /v1/reports/{run_id}` returned 500 "Failed to fetch analysis result". Removed the column from the select; existing fallback `run.get("rules_version")` already covered the read.
  4. `app/services/report_service.py` (write path) — same supabase-py chain bug as the earlier profile fix: `.insert().select().single()` raises `AttributeError`. Reverted to `.insert().execute()` + `data[0]`.
- **Hygiene scan results (clean)**: No hardcoded backend URLs, no `service_role` key leakage, no cleartext `http://` in source, console output limited to one `warn` for an actual storage error path. ngrok-related entries in `package-lock.json` are leftover from `@expo/ngrok` (Expo's `--tunnel` flag) — independent of our backend tunnel.
- **Acceptable behaviours flagged but not changed**:
  - Cross-user reads (`/v1/analysis/{id}`, `/v1/reports/{id}`) return 403 instead of 404. 404 would prevent ID enumeration; 403 is acceptable for MVP.
  - `POST /v1/analysis/run` response says `status: "pending"` even though the engine completes synchronously. Mobile only consumes `previewAnalysis` (no DB writes) so this isn't user-visible; left for a follow-up cleanup.
  - `/v1/analysis/preview` accepts unknown unit strings; the engine returns `unclassified`. Loose validation is intentional (catalog evolution) and the mobile app constrains units in its TypeScript types.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/profile_service.py`, `backend-api/app/services/ai_service.py`, `backend-api/app/services/report_service.py`

### 2026-05-01 — System-wide backend audit: AI tokens, analysis_results FK, profile update chain

- **Decision**: After user reported "everything is failing," ran a full e2e probe of every authenticated endpoint via the cloudflared tunnel (real Supabase user + JWT). Found and fixed three independent regressions; all 13 endpoints now pass and all 239 unit tests still pass.
- **Findings & fixes**:
  1. `app/services/ai_service.py:274,450` — both `gemini-2.5-flash` calls used `max_output_tokens=1024`. Same thinking-token truncation as the OCR bug (≈1k thinking tokens consumed the budget, leaving ~28 tokens for the JSON body), so AI explain replied with `"AI response parsing failed"` 500. Bumped to 4096.
  2. `app/services/analysis_service.py:249` — `analysis_results` insert payload was missing `user_id`, but the column is `NOT NULL REFERENCES public.profiles(id)`. Every `POST /v1/analysis/run` failed with `Failed to persist analysis results` 500. Added `user_id` to the payload (analysis_runs already had it; the new row just inherits it).
  3. `app/services/profile_service.py:108` — supabase-py chain `.update().eq().select().single()` is invalid (`SyncFilterRequestBuilder` has no `.select` after `.eq`); raised `AttributeError` 500 on every PUT /v1/profile. Reverted to `.update().eq().execute()` which already returns the updated row.
  4. `app/core/supabase.py` — added `create_supabase_service_client(url, key)` so `tests/integration_helpers.py` no longer breaks pytest collection (the broken import had been silently hiding 7 integration tests).
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/ai_service.py`, `backend-api/app/services/analysis_service.py`, `backend-api/app/services/profile_service.py`, `backend-api/app/core/supabase.py`

### 2026-05-01 — Gemini OCR truncation fix: max_output_tokens 1024 → 4096

- **Decision**: Raised `max_output_tokens` in `gemini_extractor.py` from 1024 to 4096 for `gemini-2.5-flash`.
- **Rationale**: `gemini-2.5-flash` consumes ~1k–1.5k internal "thinking" tokens that count against `max_output_tokens` but are invisible to the caller. With the old 1024 limit, thinking ate ~981 tokens and only ~28 were left for the actual JSON output — `raw_text` was being truncated mid-string (`"raw_text": "Supplement Facts\nServing Size: 2 Soft Gels\nServings Per Container:` then EOF), `finish_reason=MAX_TOKENS`, and `json.loads` raised `JSONDecodeError` → extractor returned `None` → pipeline fell through to Vision API + regex fallback (often itself silent on these labels). Verified directly with a Nordic Naturals Omega-3 label: at 4096 tokens, `finish_reason=STOP`, candidates_token_count=483, and 4 ingredients (Total Omega-3s 1280 mg, EPA 650 mg, DHA 450 mg, Total Fat 2 g) extracted cleanly. Free-tier billing is per-request not per-token, so the larger budget is cost-neutral.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`

### 2026-05-01 — Dev tunnel: ngrok-free → cloudflared quick tunnel

- **Decision**: Replaced the ngrok-free static-domain agent in `backend-api/start.bat` with `cloudflared tunnel --url http://localhost:8000` (Cloudflare quick tunnel, `*.trycloudflare.com`). Mobile env (`EXPO_PUBLIC_BACKEND_API_URL`) must be updated to the printed URL after each tunnel relaunch and Metro restarted with `--clear`.
- **Rationale**: Mobile device on KR network could not reach `bash-naturist-humble.ngrok-free.dev` at all (browser-level failure, not just app). OCR pipeline step 3 (`POST /v1/ocr/normalize`) consistently surfaced `Network request failed` even though Supabase calls (steps 1–2) succeeded — confirming the block is specific to `*.ngrok-free.dev`. Cloudflare quick tunnel is unblocked on KR networks, requires no account, and the URL stays stable as long as the agent process is left running (PC kept on until production deploy).
- **Owner**: Claude Code
- **Links**: `backend-api/start.bat`, `nutriSenseApp/.env.local`, `nutriSenseApp/lib/backend-api.ts`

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
