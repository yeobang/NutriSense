# i18n and localization strategy

<!-- Update when: a new supported language is added, locale file structure changes, or OCR language support expands. -->

> Post 2026-05-04 pivot: multilingual support is **a stack-input convenience**, not the product identity. NUTRISENSE is a wearable-data-first recovery + supplement-stack assistant; the multilingual OCR sub-feature exists because users buy supplements internationally and the supplement-stack stream needs to ingest those labels accurately. This document remains the authority on app UI language + label input language strategy.

NUTRISENSE supports multilingual supplement label input as a sub-feature inside the supplement-stack stream. This document defines the strategy for both the **app UI language** and **label input language**.

These are two distinct problems:
- **App UI language**: the language the app's interface is displayed in
- **Label input language** (sub-feature): the language(s) on the supplement label being scanned via the OCR sub-pipeline

---

## App UI language

### Primary: Korean (ko)

The app UI is Korean-first. All screen copy, error messages, empty states, and OCR review prompts are written in Korean by default.

### Secondary: English (en)

English support is required for users who prefer English. Locale switching must be supported via device language setting or in-app setting.

### Post-MVP

Japanese and Chinese app UI are out of scope for MVP. The app can parse Korean, Japanese, and Chinese labels, but the app interface itself does not switch to those languages at launch.

---

## Label input languages (OCR sub-feature)

> The OCR sub-pipeline (Stages S1–S3 in the supplement-stack stream) supports four languages so users can add supplements they buy abroad. Multilingual canonical-name resolution is handled by the matcher in `app/services/normalization.py` against the DB-backed `ingredient_aliases` table (~1100 rows across ko/en/ja/zh as of 2026-05-02).

Supported for first-open:

| Language | Code | Label format |
|----------|------|-------------|
| Korean | `ko` | 영양성분표 format; mixed Korean/English text |
| English | `en` | Supplement Facts (NLEA) panel |
| Japanese | `ja` | 栄養成分表; mixed kanji/katakana/Latin |
| Chinese (Simplified) | `zh-Hans` | 营养成分表 |
| Chinese (Traditional) | `zh-Hant` | 營養成分表 (best-effort, same pipeline as Simplified) |

Labels frequently mix languages. A Korean product may have English ingredient names; a Japanese product may use Latin unit abbreviations. The OCR pipeline must handle this gracefully.

---

## Locale file structure (app bundle)

Static locale files are bundled with the app. The backend never generates user-visible UI copy.

```
nutriSenseApp/
  locales/
    ko.json    ← primary
    en.json    ← secondary
```

### Key naming convention

Keys use dot-separated namespaces. Examples:

```json
{
  "ocr.review.title": "성분 확인",
  "ocr.review.needs_review_badge": "확인 필요",
  "ocr.review.low_confidence_prompt": "일부 성분을 정확히 인식하지 못했습니다. 직접 확인해주세요.",
  "ocr.review.unmatched_ingredient": "인식되지 않은 성분입니다. 직접 입력하거나 건너뛰세요.",
  "analysis.summary.attention_needed": "주의가 필요합니다",
  "analysis.summary.on_track": "섭취량이 적절합니다",
  "analysis.caution.duplicate_nutrient": "현재 섭취 중인 제품과 동일한 성분이 있습니다.",
  "analysis.caution.above_upper_limit": "상한 섭취량을 초과할 수 있습니다.",
  "ai.disclaimer": "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요.",
  "common.consult_professional": "전문가와 상담하세요."
}
```

### Rules

- Keys are stable identifiers — never change a key without updating all locale files.
- The backend uses `headline_key` and `body_key` fields that the app resolves to locale strings.
- Locale strings never come from the backend; the backend sends keys, the app resolves them.
- Plural handling: use a suffix convention (`_one`, `_other`) rather than a complex plural library for MVP.

---

## Ingredient name localization

The canonical ingredient name is in **English** (internal identifier). Display names in Korean and other languages come from the `ingredient_aliases` table.

When displaying ingredient names to Korean users:
1. Use the localized `name` from the API response when available.
2. Fall back to `canonical_name` (English) if Korean alias is missing.
3. Always show the `original_text` from OCR alongside the canonical name in review screens so users can verify the mapping.

---

## Reference value locale considerations

The provisional `1.0.0.json` rules use NIH ODS reference values. The KDCA (Korea Disease Control and Prevention Agency) publishes Korean-specific Dietary Reference Intakes (DRI) that may differ from NIH values for some nutrients.

**Decision needed before public launch**: which authority's values to use for Korean users. Options:
- Use NIH for all users (simplest; internationally consistent)
- Use KDCA for Korean-locale users, NIH for others (more accurate for Korean users; more complex)
- Display which authority was used alongside thresholds (transparent; adds UI complexity)

Until this decision is made, all thresholds are NIH-based and marked `provisional_bootstrap`.

---

## OCR language hint strategy

When calling Google Cloud Vision API:

1. If the user selected a label language in the UI: set that as the primary `languageHint`.
2. Default (no selection): `languageHints: ["ko", "en", "ja", "zh"]`.
3. Always include at least `["ko", "en"]` since most labels have some English regardless of primary language.

Language detection is never used to filter results — it is a hint only. The alias lookup handles mixed-language ingredient names regardless of the detected language.

---

## Open questions

- [ ] Should the app detect device locale automatically and switch between Korean and English UI, or require explicit in-app language selection?
- [ ] KDCA vs NIH reference values for Korean users: must be decided before `1.0.0.json` is promoted from `provisional_bootstrap` to stable.
- [ ] Chinese Traditional vs Simplified: should the alias table maintain separate entries, or use a single normalized form?
- [ ] Post-MVP languages: which language to add next based on user demand (Japanese UI? Chinese UI?)?
