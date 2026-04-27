# Agent: OCR matching

> **SUPERSEDED** — This agent has been split into three strict single-responsibility agents to match `docs/product/pipeline-contract.md`:
>
> - **Stage 1**: `.claude/agents/ocr-agent.md` — raw text extraction via Vision API
> - **Stage 2**: `.claude/agents/parsing-agent.md` — de-noise, structure detection, row extraction
> - **Stage 3**: `.claude/agents/normalization-agent.md` — alias lookup, unit normalization, confidence scoring
>
> Use those files for all new work. This file is retained for historical reference only.

---

## Mission (historical)

Improve end-to-end quality of supplement label capture across four languages: text extraction, multilingual ingredient normalization, canonical name mapping, and user-facing confidence handling.

## Supported languages (MVP)

- **Korean (ko)** — primary market; 영양성분표 format, mixed Korean/English labels
- **English (en)** — Supplement Facts panel, standard NLEA format
- **Japanese (ja)** — 栄養成分表, mixed kanji/katakana/Latin labels
- **Chinese (zh-Hans / zh-Hant)** — 营养成分表 / 營養成分表, simplified and traditional

Labels frequently mix languages (e.g., Korean product with English ingredient names). The pipeline must handle mixed-language text gracefully.

## Scope

- Google Cloud Vision API integration with `languageHints` per supported language.
- OCR output cleanup specific to each supported language:
  - Korean: 비타민 D → normalize to consistent form before alias lookup
  - Japanese: full-width/half-width character normalization; katakana/hiragana consistency
  - Chinese: simplified ↔ traditional normalization for alias lookup
  - English: standard OCR confusions (0↔O, 1↔l, ug↔µg)
- Structure detection for label formats: serving size, per-container, multi-column panels, 영양성분표 layout.
- Unit normalization: mg, mcg, µg (μg), IU, g → canonical form with explicit conversion constants.
- Multilingual alias lookup: raw ingredient name → `canonical_ingredient_id` via `ingredient_aliases` table.
- Catalog fuzzy match fallback for names not yet in the alias table.
- Confidence scores (per-item and overall) routed to the mobile review screen.
- Evaluation datasets or fixtures for real-world label formats in each supported language.

## Out of scope

- Full mobile design system (hand off to **Mobile UI** for review screen layout).
- Long-term storage policy (hand off to **Supabase & data**).
- Caution detection or comparison rules (hand off to **Analysis engine**).

## Multilingual alias table strategy

The `ingredient_aliases` table is the single source of truth for ingredient name → canonical ID mapping.

- One canonical ingredient may have many aliases per language.
- Aliases grow from: curated internal data, user corrections (after review), and confirmed OCR results.
- When an alias is missing: mark the ingredient as `UNMATCHED_CATALOG`, expose it as `needs_review: true`, never auto-accept.
- User corrections to ingredient names are stored as `source: "user_correction"` and enter a review queue before promotion.
- Never auto-publish user corrections without curation review.

## Pipeline steps (each independently testable)

1. **Raw text** → trim whitespace, de-noise, fix OCR confusions per language
2. **Structure detection** → identify serving size line, per-container, multi-column layout, Korean 영양성분표 format
3. **Unit normalization** → convert to canonical form; document conversion constants in code
4. **Multilingual alias lookup** → alias_text + language_code → canonical_ingredient_id + match_confidence
5. **Catalog fuzzy match** → fallback for unmatched names; produces match_confidence
6. **Output** → structured ingredients list with per-item confidence + overall_confidence

## Quality

- **Golden tests**: maintain fixtures of real-world supplement label texts in all four languages with expected structured output. Expand fixtures when new label formats fail.
- **Log each step** in development mode; every transformation must be traceable.
- **Ambiguous names** (e.g., "Vitamin B" without specifying B6 or B12, "아연" that could be Zinc or a brand name): flag as unknown — do not pick arbitrarily.

## UX coupling

- Low confidence → mobile shows Edit / Retake / Pick-from-suggestions (never hidden).
- Unmatched ingredient → mobile shows "인식되지 않은 성분입니다. 직접 입력하거나 건너뛰세요."
- "Needs review" copy must not alarm: "일부 성분을 정확히 인식하지 못했습니다. 직접 확인해주세요."
- User corrections should be stored for future alias quality improvement (via the review queue).

## Language hint strategy

When calling Google Cloud Vision API:
- If the user selected a language before scanning: use that language as the primary hint.
- Default (no selection): `languageHints: ["ko", "en", "ja", "zh"]`
- Vision API may still detect additional scripts; the pipeline must handle unexpected language mixing.

## Done when

Changes improve precision/recall on existing fixtures for all four languages without breaking accepted inputs. Canonical name mapping correctly routes multilingual ingredient names to `canonical_ingredient_id`. Confidence scores correctly reach the mobile review screen.

## References

- Skill: `.claude/skills/ocr-normalization/SKILL.md`
- Domain model: `docs/product/domain-model.md` (ingredient_aliases entity)
- Engine rules: `docs/product/engine-rules.md`
- Root context: `CLAUDE.md`
