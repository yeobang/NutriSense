---
name: ocr-normalization
description: Normalize OCR text, units, and fuzzy matching for supplement labels in Korean, English, Japanese, and Chinese, with testable pipelines and safe fallbacks.
---

# OCR normalization

Use this skill when improving supplement label capture, string cleanup, canonical name mapping, or catalog matching. Applies to `backend-api` normalization logic and any mobile-side pre-processing.

## Supported languages (MVP)

- Korean (ko)
- English (en)
- Japanese (ja)
- Chinese Simplified (zh-Hans) / Traditional (zh-Hant) — best-effort

## Absolute rules

- **Raw OCR output is not authoritative.** It must be normalized and human-reviewed before being saved to the database.
- **Never silently drop quantities.** If a quantity is ambiguous, output an explicit unknown — not zero, not a guess.
- **Always expose confidence scores.** Every matched ingredient must carry a per-item confidence value that downstream code can act on.
- **Canonical name mapping is required before comparison.** Never compare raw label text across languages. Always resolve to `canonical_ingredient_id` first.

## Google Cloud Vision API setup

- Call `document_text_detection` with `languageHints`.
- Default hints: `["ko", "en", "ja", "zh"]`.
- If the user selects a label language before scanning, prioritize that language as the first hint.
- Vision API may still detect additional scripts when hints are set; handle gracefully.

## Pipeline steps (each independently testable)

### 1. Raw text → trim and de-noise (per language)

**Korean**:
- Normalize whitespace between Korean characters and Latin letters (e.g., `비타민D` → `비타민 D`)
- Normalize Unicode variants: 비타민 vs ビタミン vs 维生素 (separate handling per language)
- Common OCR confusions in Korean labels: `O`↔`0`, `I`↔`1`, `ug` → `µg`

**English**:
- Standard OCR confusions: `0`↔`O`, `1`↔`l`, `ug`↔`µg`, `mcg`↔`μg`
- Strip stray punctuation and line breaks within ingredient names

**Japanese**:
- Normalize full-width ↔ half-width characters (`Ａ` → `A`, `ｍｇ` → `mg`)
- Normalize katakana variants: カルシウム vs カルシウム
- Common mixed-script labels: ingredient name in katakana, unit in Latin

**Chinese**:
- Normalize simplified ↔ traditional for alias lookup (use a mapping table)
- Common OCR confusion: similar-looking characters in Chinese that affect ingredient names
- Labels may use both 公克 (Traditional) and 克 (Simplified) for grams

### 2. Structure detection

- Identify the serving size line (`1정`, `1 tablet`, `1粒`, `1錠`)
- Identify per-container total vs. per-serving amounts
- Handle multi-column panels (Korean 영양성분표 format often uses two columns)
- Handle nested sub-ingredient lists (e.g., `Vitamin B complex ... Vitamin B1 ... B2 ...`)
- Korean 영양성분표 specific: `1일 섭취량`, `% 영양소 기준치` lines must be correctly identified as metadata, not ingredients

### 3. Unit normalization

Convert all quantities to canonical form with explicit constants in code:

```python
# Explicit conversion constants (must be in code, not comments)
MCG_PER_MG = 0.001
IU_VITAMIN_D_TO_MCG = 0.025      # 1 IU Vitamin D = 0.025 mcg
IU_VITAMIN_A_TO_MCG_RAE = 0.3   # 1 IU Vitamin A = 0.3 mcg RAE (retinol activity equivalents)
IU_VITAMIN_E_TO_MG = 0.67       # 1 IU Vitamin E (natural) = 0.67 mg
```

- Canonical units: `mg`, `mcg`, `IU`, `g`
- Reject ambiguous unit merges; prefer flagging over guessing
- If the unit is unrecognizable, output `unit: null` and `needs_review: true`

### 4. Multilingual alias lookup

Map the cleaned ingredient name string to a `canonical_ingredient_id`:

```
cleaned_name (any language)
  → case-insensitive lookup in ingredient_aliases table
      WHERE alias_text = cleaned_name AND language_code = detected_language
  → if match: return canonical_ingredient_id + match_confidence
  → if no match: try fuzzy match against same-language aliases
  → if still no match: UNMATCHED_CATALOG, needs_review: true
```

- Lookup is case-insensitive and whitespace-normalized.
- Fuzzy match threshold: if match_confidence < `OCR_LOW_CONFIDENCE_THRESHOLD`, mark `needs_review: true`.
- Never auto-select a fuzzy match below the confidence floor.
- If the ingredient name is ambiguous (e.g., "Vitamin B" without specifying B6 or B12; "아연" that could match multiple canonical entries): flag as unknown — do not pick arbitrarily.

### 5. Output

Structured ingredient list with per-item and overall confidence:

```json
{
  "original_text": "비타민 D3 1,000 IU",
  "canonical_name": "Vitamin D3",
  "canonical_name_ko": "비타민 D3",
  "canonical_ingredient_id": "uuid",
  "quantity": 1000.0,
  "unit": "IU",
  "match_confidence": 0.97,
  "needs_review": false
}
```

## Quality

- **Golden tests**: maintain fixtures of real-world supplement label texts in all four languages with expected structured output. Add a fixture when a new label format fails.
- **Log each step** in development mode. Every transformation must be traceable.
- **Expand fixtures** when a new language format or a novel product category causes failures.

## UX coupling

- Low confidence or unmatched → mobile shows Edit / Retake / Pick-from-suggestions (never hidden).
- Unmatched ingredient copy: "인식되지 않은 성분입니다. 직접 입력하거나 건너뛰세요."
- "Needs review" copy: "일부 성분을 정확히 인식하지 못했습니다. 직접 확인해주세요."
- User corrections are stored with `source: "user_correction"` and enter a review queue — never auto-published to the alias table.

## Done when

Changes improve precision/recall on existing fixtures for all four supported languages without breaking accepted inputs. Canonical name mapping correctly routes multilingual ingredient names to `canonical_ingredient_id`. Confidence scores and `canonical_name_ko` correctly reach the mobile review screen.
