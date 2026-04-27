---
name: ocr-normalization
description: Normalize OCR text, units, and fuzzy matching for supplement labels with testable pipelines and safe fallbacks.
---

# OCR normalization

Use this skill when improving supplement label capture, string cleanup, or catalog matching. Applies to `/backend-api` normalization logic and any mobile-side pre-processing.

## Absolute rules

- **Raw OCR output is not authoritative.** Must be normalized and human-reviewed before saving to the database.
- **Never silently drop quantities.** Ambiguous quantity → explicit unknown, not zero or a guess.
- **Always expose confidence scores.** Every matched ingredient carries a per-item confidence value.

## Pipeline

1. **Raw text** → trim, de-noise, fix OCR confusions (`0↔O`, `1↔l`, `ug→µg`)
2. **Structure detection** → serving size, "per container," multi-column layouts
3. **Unit normalization** → mg, mcg/µg, IU (explicit conversion constants per nutrient); reject ambiguous merges
4. **Catalog fuzzy match** → ingredient name → catalog ID + confidence + original string (audit trail)
   - Below threshold → `needs_review: true`, never auto-accepted

## Quality

- Golden test fixtures: real-world messy supplement labels → expected structured output. Expand when new formats fail.
- Each pipeline step independently traceable and unit-testable.
- Ambiguous catalog entries (e.g. "Vitamin B" without specifying B6/B12) → flag as unknown, do not guess.

## UX coupling

- Low confidence → mobile renders Edit / Retake / Pick from suggestions (never hidden).
- Copy: "일부 성분을 직접 확인해주세요." (not alarming).
- User corrections logged for future matching improvement if feedback loop is built.

## Done when

Precision/recall improves on existing fixtures without breaking accepted inputs. Confidence scores reach the mobile review screen correctly.
