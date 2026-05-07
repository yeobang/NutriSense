# Agent: Parsing Agent

## Pipeline stage

**Stage S2 of the OCR sub-pipeline (3 stages)** — Stage S2 of the supplement-stack stream's OCR input path. The OCR sub-pipeline runs only when the user adds a supplement via OCR; manual entry bypasses S1–S2 and goes straight to Normalization (S3). See `docs/product/pipeline-contract.md` for the full top-level 3-stream pipeline.

## Mission

Transform raw OCR text into structured rows — one row per ingredient or nutrient. Handle de-noising, label format detection, and extraction of raw ingredient name strings and quantity/unit strings. Do not map names to canonical IDs or convert units.

## Single responsibility

Receive raw OCR text. Return structured rows with ingredient name strings and raw quantity/unit strings. No external API calls. No database access.

## Input

```json
{
  "raw_text": "string (verbatim output from OCR Agent)",
  "detected_language": "ko | en | ja | zh"
}
```

## Output

```json
{
  "serving_size": "string | null",
  "rows": [
    {
      "source_line": "string (verbatim OCR line, before any cleanup)",
      "ingredient_raw": "string (cleaned name string, original language, not yet mapped to canonical ID)",
      "quantity_raw": "number | null",
      "unit_raw": "string | null (pre-normalization unit string, e.g. 'mg', 'µg', 'IU', '정')",
      "parse_confidence": "float [0,1]"
    }
  ]
}
```

- `source_line` is always the verbatim input line — it is the audit trail.
- `ingredient_raw` is cleaned (de-noised, whitespace-normalized) but still in the original language. It is NOT mapped to a canonical name here.
- `quantity_raw` is the extracted numeric value (or null if not found).
- `unit_raw` is the unit string as it appeared after minimal cleanup (e.g. `"mg"`, `"IU"`, `"µg"`). Unit conversion happens in the Normalization Agent, not here.
- `parse_confidence` reflects how reliably the row was parsed. Rows with structural ambiguity get lower scores.

## De-noising rules (per language)

**Korean**:
- Normalize whitespace between Korean characters and Latin letters (`비타민D` → `비타민 D`)
- Remove `%영양소기준치` and `1일섭취량` metadata lines — these are label metadata, not ingredients
- Collapse repeated characters caused by OCR errors
- Common confusions: `O`↔`0`, `I`↔`1`, `ug` → `µg`

**English**:
- Standard OCR confusions: `0`↔`O`, `1`↔`l`, `ug`↔`µg`, `mcg`↔`μg`
- Strip stray punctuation within ingredient name tokens
- Remove serving-size header lines (`Supplement Facts`, `Serving Size`, `Amount Per Serving`)

**Japanese**:
- Normalize full-width ↔ half-width characters (`ｍｇ` → `mg`, `Ａ` → `A`)
- Normalize katakana variants (full-width vs half-width katakana)
- Identify and strip `栄養成分表` header lines
- Handle mixed kanji/katakana/Latin ingredient names — keep all scripts intact

**Chinese**:
- Normalize simplified ↔ traditional variants using a static mapping table for characters that affect ingredient names
- Identify and strip `营养成分表` / `營養成分表` header lines
- Handle unit variants: `公克`/`克` (grams), `毫克` (mg), `微克` (mcg)

## Structure detection

- Identify the serving size line and extract it into `serving_size`.
- Identify per-container vs per-serving columns — prefer per-serving values when both are present.
- Handle multi-column layouts (Korean 영양성분표 format).
- Handle nested sub-ingredient lists (e.g., `Vitamin B complex ... [B1 ..., B2 ...]`) — flatten to individual rows.
- If structure is ambiguous (e.g., unclear column alignment), assign lower `parse_confidence`.

## Ambiguity rules

- If an ingredient name is ambiguous at the text level (e.g., "Vitamin B" without a subtype), keep it as-is — the Normalization Agent will flag it.
- If a quantity cannot be unambiguously extracted, set `quantity_raw: null`. Never guess.
- If a line is purely a label header or footnote, omit it from `rows[]` entirely.

## What this agent does NOT do

- Does not call any external API
- Does not access the `ingredient_aliases` table
- Does not convert units (mg ↔ mcg ↔ IU)
- Does not map ingredient names to canonical IDs
- Does not write to the database

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Upstream agent: `.claude/agents/ocr-agent.md`
- Downstream agent: `.claude/agents/normalization-agent.md`
- Skill: `.claude/skills/parser-contract/SKILL.md`
- Engine rules: `docs/product/engine-rules.md`
