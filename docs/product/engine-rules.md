# Engine rules

<!-- Update when: new analysis categories are added, scoring methodology changes, OCR provider changes, supported languages change, or unit conversion rules are revised. -->

> Post 2026-05-04 pivot: this document covers the **supplement-stack analysis engine** (Stage S4 in the supplement-stack stream). The deterministic **recovery analyzer** has its own contract in `wearable-recovery-spec.md`. Both analyzers are deterministic, both feed the AI Condition Assistant, and neither is an LLM. This document remains canonical for the supplement-stack engine specifically.

Rules for the supplement-stack analysis engine: deterministic comparison of the user's current stack against per-source intake / upper-limit values, multilingual ingredient standardization, OCR normalization (sub-feature input). Apply to `backend-api` (FastAPI service) and any edge function that computes supplement-related numbers and classifications.

## Primary output model (supplement-stack stream)

The supplement-stack analyzer's output feeds questions 3 and 4 of the top-level "today's read" output model defined in `product-vision.md`:

3. **Does my supplement stack overlap or stand out?** — overlap / excess / deficiency flags
4. **Should I be cautious?** — caution flags from interactions / conditions / medications / pregnancy / Evidence-Library-linked rules

The classification vocabulary (`reduce`, `keep`, `consider_adding`, `unclassified`) and `reason_code` values are **machine-readable outputs** of the engine, not user-facing copy. The mobile app and the AI Condition Assistant render them into Korean (or the user's preferred language) explanation. Never surface raw classification codes directly to users.

## Scope

This engine covers **supplements and medicine labels** as input. The deterministic comparison applies to both categories. Caution rules for medicine labels must be especially conservative — the app must always recommend professional consultation when a medicine entry is in scope. This engine does NOT cover wearable / recovery analysis (see `wearable-recovery-spec.md` Recovery Analyzer contract).

## Absolute rules (never break)

- **Raw OCR output is not authoritative** until it has passed the full normalization pipeline AND been confirmed by the user.
- **Never embed business rules in the mobile app.** Comparison logic and caution rules belong in `backend-api`.
- **Never silently drop quantities.** Prefer explicit unknowns ("amount unknown") over wrong precision.
- **Ingredient identity is determined by canonical name, not label text.** Two labels using different names for the same nutrient (e.g., Vitamin B9 / 엽산 / 葉酸 / Folsäure) must map to the same canonical ingredient before comparison.
- **Deterministic analysis must never call an LLM.** The comparison engine produces the same output for the same input every time. See `docs/product/pipeline-contract.md`.
- **Medicine labels require extra caution.** When processing a medicine label, all caution flags must default to recommending professional consultation. Do not suppress caution flags for medicine-supplement interactions.

## Analysis API

- **Validate at the boundary**: Pydantic request/response models must reject ambiguous or incomplete payloads early.
- **Pure logic in testable functions**: HTTP handlers stay thin; comparison and aggregation live in pure functions that unit tests can cover without HTTP.
- **Stable contracts**: Prefer additive JSON fields for mobile clients. Document all breaking changes in `docs/product/portfolio-log.md` before deploying.
- **Consistent errors**: Use the service's standard status codes and error shapes throughout.

## Numbers and thresholds

- **Document assumptions explicitly**: Units (mg, mcg, µg, IU), daily reference values (RDA, UL), and safe limits must be in code constants or config — not only in comments.
- **Edge cases must have defined behavior**:
  - Missing data → skip and flag as unknown, or use a documented safe default.
  - Zero quantities → treat as absent; do not divide.
  - Out-of-range values → clamp with a warning logged, or reject with an error; never silently accept.
- **Unit conversion**: Express explicit conversion factors in code (e.g. `IU_to_mcg_vitamin_D = 0.025`). No implicit conversions.

## Reference values

**Current status (2026-05-03)**: Rules ship as **per-source files**: `app/analysis/rules/1.0.0-{kdca,nih,cns,mhlw}.json`. The engine picks the file based on `profiles.reference_source` (default `kdca`); a user can be assigned `nih`/`cns`/`mhlw` instead. Each file holds the same canonical set (20 nutrients: Vitamin A, B1, B2, B3, B6, B12, C, D, E, K2, Folate, Biotin, Iodine, Selenium, Copper, Magnesium, Omega-3, Zinc, Calcium, Iron) but with regulator-specific RDA/UL values. All files remain `status: provisional_bootstrap` and need medical review before stable promotion.

**Catalog-vs-rules gap**: `supplements_catalog` now has ~158 canonicals (post DSLD enrichment, 2026-05-02), but the rules files cover 20. Ingredients outside the rules set are returned as `unclassified` (no per-nutrient threshold to compare against). Continued expansion is useful, but the pre-launch 20+ baseline is now met; medical review remains the release blocker.

**Rule**: Reference value source must be documented in the rules file alongside each nutrient's threshold. Do not mix sources without explicitly noting which authority each value comes from.

## Ingredient standardization

Because labels appear in multiple languages, ingredient names must be normalized before any comparison can occur.

### Canonical ingredient mapping

```
Raw OCR ingredient name (Korean / English / Japanese / Chinese)
  → Multilingual alias lookup in `ingredient_aliases` table
      → alias_text + language_code → canonical_ingredient_id
  → If match: use canonical_ingredient_id for comparison
  → If no match: UNMATCHED_CATALOG — flag for user review, do not compare
```

- The alias lookup is case-insensitive and accent-normalized.
- Common OCR confusions per language must be handled before alias lookup:
  - Korean: 비타민 D / 비타민D / Vit.D → normalize before lookup
  - Japanese: カルシウム / カルシウム (half/full width) → normalize
  - Chinese: 维生素C / 維生素C → normalize simplified/traditional
  - English: standard OCR confusions (0↔O, 1↔l, ug↔µg)
- Aliases are maintained in `ingredient_aliases` table and grow from real usage + curation.
- New aliases can be proposed when a user manually corrects an OCR result; they enter a review queue, not auto-published.

## Comparison and classification

The comparison engine produces a classification for each `nutrient_entry` in the scanned product against the user's current stack.

### Classification values

Each `nutrient_entry` maps to one of four values: **`reduce`**, **`keep`**, **`consider_adding`**, or **`unclassified`**.

These come from deterministic rules first. The AI explanation layer overlays them — it must not contradict the deterministic result, only explain it.

Thresholds that drive classifications must be versioned: if threshold values change, existing user data must not silently re-classify without notice.

### `overall_status` computation

The engine computes one `overall_status` per analysis run:

| Condition | `overall_status` |
|-----------|-----------------|
| Any `nutrient_entry` is classified `reduce` | `attention_needed` |
| No `reduce`, and at least one `keep` or `consider_adding` | `on_track` |
| All entries are `unclassified`, or the user has no `nutrient_entries` | `incomplete` |

Priority: `attention_needed` > `on_track` > `incomplete`.

### MVP `reason_code` vocabulary (rules_version: "1.0.0")

These codes are stable machine-readable values. Mobile clients map them to localized display copy; they are never shown to users verbatim.

| Code | Classification | Meaning |
|------|---------------|---------|
| `WITHIN_RANGE` | `keep` | Quantity is within the reference intake range |
| `ABOVE_UPPER_LIMIT` | `reduce` | Quantity exceeds the upper tolerable intake level (UL) |
| `BELOW_REFERENCE_INTAKE` | `consider_adding` | Quantity is below the recommended daily intake (RDI/RDA) |
| `DUPLICATE_NUTRIENT` | `reduce` | Same or functionally similar nutrient appears in multiple supplement_logs; combined total may exceed safe range |
| `UNMATCHED_CATALOG` | `unclassified` | Ingredient could not be matched to the canonical catalog with sufficient confidence |
| `MISSING_QUANTITY` | `unclassified` | Ingredient quantity is `null`; cannot classify without a numeric value |

New `reason_code` values may be added in future rules versions without a breaking API change. Removing or renaming an existing code requires a version bump.

### `rules_version` source

- Rules live in static, immutable, versioned JSON files: `backend-api/app/analysis/rules/<version>.json`
- Active version is loaded at startup via `ANALYSIS_RULES_VERSION` env var
- Adding a new version = adding a new file. Existing files are never mutated.
- A DB-backed rules table is not used.

## Caution detection

In addition to quantity-based classification, the engine applies caution rules against the user's profile:

- **Condition cautions**: certain ingredients require extra care for specific conditions (e.g., iodine and thyroid conditions, iron and hemochromatosis). Flagged as `CONDITION_CAUTION`.
- **Medication cautions**: flag ingredient combinations that may interact with disclosed medications. Initially implemented as a simple allowlist of known pairs. Flagged as `MEDICATION_CAUTION`.
- **Pregnancy cautions**: flag ingredients with known pregnancy or breastfeeding restrictions. Flagged as `PREGNANCY_CAUTION`.

Caution codes are informational only. The mobile app must display them with "전문가와 상담하세요" framing — never as prohibitions.

**MVP caveat**: Condition and medication caution coverage is intentionally limited at launch. The system flags what it knows; it does not claim comprehensive interaction coverage. Every caution response must include language such as "이 내용은 참고용입니다."

## OCR normalization pipeline

**OCR provider (2026-04-27): Gemini 2.5 Flash (primary), Google Cloud Vision API (fallback).**

Primary: `gemini-2.5-flash` via `google-genai>=1.10.0` SDK. Handles multilingual label layouts (Korean/Japanese/Chinese/English) in a single VLM call. Returns raw text + ingredients directly. `GEMINI_API_KEY` env var required. The current key has observed free-tier quota of 20 requests/day; production needs paid quota or aggressive caching/rate limits.

Fallback: Google Cloud Vision API (`document_text_detection`) + regex pipeline. Activates when `GEMINI_API_KEY` is not set or Gemini call fails. Returns per-symbol confidence scores.

**Supported languages for MVP: Korean (ko), English (en), Japanese (ja), Chinese (zh-Hans / zh-Hant).**

```
Image (from Supabase Storage)
  → [Primary] Gemini 2.5 Flash: single VLM call → raw_text + structured ingredients
  → [Fallback] Google Cloud Vision API: document_text_detection (languageHints: ["ko","en","ja","zh"])
      → fullTextAnnotation with per-symbol confidence (0.0–1.0)
  → overall_confidence = mean(symbol.confidence for all symbols)
  → Trim / de-noise (repeated chars, OCR confusions per language)
  → Structure detection (serving size, per-container, multi-column, Korean 영양성분표 format)
  → Unit normalization (mg, mcg, µg, IU → canonical form with explicit constants)
  → Multilingual alias lookup (ingredient name → canonical_ingredient_id + match_confidence)
  → Catalog fuzzy match for unmatched items
  → Output: structured ingredients list with per-item confidence + overall_confidence
```

**Confidence thresholds** (env-configurable, default values):

| Env var | Default | Meaning |
|---------|---------|---------|
| `OCR_HIGH_CONFIDENCE_THRESHOLD` | `0.85` | Above this: show result with soft verify prompt |
| `OCR_LOW_CONFIDENCE_THRESHOLD` | `0.70` | Below this: force edit or retake; no direct save |

## Security and privacy

- Do not log raw health payloads, OCR label contents, or AI assistant request/response text in structured logs without explicit policy approval.
- Service role keys and Supabase bypass paths stay on the server (`backend-api`) only; never in mobile code.
- Supplement label images stored in Supabase Storage must have appropriate RLS / bucket policies.

## Retention rules for OCR data

- `ocr_sessions` rows (including `raw_text`, `normalized_result`): **90 days** from `reviewed_at` or `created_at`, then hard-delete eligible.
- Supabase Storage label images: deleted when the associated `ocr_session` row is purged.
- `backend-api` must never log `raw_text` or `normalized_result` in structured logs. Session ID and confidence level are safe to log.
- AI assistant responses: retained with the associated `analysis_run` for as long as `analysis_runs` are retained (indefinite; deleted only on account deletion).

## Open questions

- [ ] Per-regulator value review: `1.0.0-{kdca,nih,cns,mhlw}.json` files exist but all are still `provisional_bootstrap`. Promote to `stable` requires per-source medical sign-off.
- [x] Expand the rules set beyond 20 nutrients baseline: **implemented** — all four source files cover the original core set plus Vitamin A, B-complex, Iodine, Selenium, Copper, Vitamin E, and Vitamin K2. Vitamin A uses `mcg` RAE-equivalent input, folate uses `mcg` DFE-equivalent input, and Vitamin K2 uses total Vitamin K AI as a proxy; form-specific conversions are still normalization follow-ups.
- [ ] `DUPLICATE_NUTRIENT` detection: how is "same or functionally similar" defined? (Vitamin D2 vs D3, different magnesium forms). Needs a defined equivalence map in `1.0.0.json`.
- [ ] Per-profile threshold adjustments: do conditions or medications adjust classification thresholds? (e.g., hypothyroidism and iodine). Needs product + safety review decision.
- [x] Age/sex threshold selection path: **implemented** — profile DOB/gender derive `age_band` and `sex`; threshold resolution supports `per_demographic`, `per_sex`, `per_age_band`, `per_life_stage`, then `value`. Current rules mostly use `per_life_stage`; Track 2 adds broader nutrient data.
- [ ] Caution rule coverage: which condition/medication pairs are covered at MVP launch? Needs a defined MVP scope list.
- [ ] Multilingual alias seed: initial set of canonical ingredients with ko/en/ja/zh aliases needed before launch.
- [x] OCR confidence thresholds: **decided** — high ≥ 0.85, low < 0.70 (env-configurable defaults).
- [x] `rules_version` source: **decided** — static file, env-pinned.
- [x] `overall_status` computation: **decided** — see above.
- [x] MVP `reason_code` vocabulary: **decided** — 6 codes defined above for `rules_version: "1.0.0"`.
- [x] Reference value source (provisional): **decided + implemented** — per-source files `1.0.0-{kdca,nih,cns,mhlw}.json`; engine reads `profiles.reference_source` (default `kdca`). All files still `provisional_bootstrap`.
- [x] `UNSUPPORTED_PRODUCT_TYPE` reason code: emitted at run-level (not per-nutrient) when every supplement_log was excluded by the product-type gate (medicine/food). Stored on `analysis_results.reason_code`.

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Skills: `.claude/skills/fastapi-analysis-engine/SKILL.md`, `.claude/skills/ocr-normalization/SKILL.md`
- Data changes: `.claude/skills/supabase-schema-guard/SKILL.md`
- Architecture context: `docs/product/system-architecture.md`
