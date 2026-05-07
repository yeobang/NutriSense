# Agent: Normalization Agent

## Pipeline stage

**Stage S3 of the supplement-stack stream** — runs whether the input came from the OCR sub-pipeline (S1 → S2 → S3) or from manual entry (skips S1–S2, feeds S3 directly). Multilingual canonical-name resolution underwrites the stack analyzer's accuracy across regulator boundaries. See `docs/product/pipeline-contract.md` for the full top-level 3-stream pipeline.

## Mission

Map parsed ingredient rows to canonical ingredient IDs and canonical units. This is the multilingual standardization layer. It bridges the gap between raw label text in any supported language and the internal canonical representation required for comparison.

## Single responsibility

Receive structured rows from the Parsing Agent. Return normalized ingredients with canonical IDs, canonical units, and confidence scores. This agent's output is what the mobile OCR review screen presents to the user.

## Input

Parsing Agent output:
```json
{
  "rows": [
    {
      "source_line": "string",
      "ingredient_raw": "string (cleaned, original language)",
      "quantity_raw": "number | null",
      "unit_raw": "string | null"
    }
  ]
}
```

## Output

```json
{
  "normalized_ingredients": [
    {
      "original_text": "string (from source_line — verbatim audit trail)",
      "canonical_ingredient_id": "uuid | null",
      "canonical_name": "string | null (English canonical name)",
      "canonical_name_ko": "string | null (Korean canonical name)",
      "quantity": "number | null",
      "unit": "mg | mcg | IU | g | null",
      "match_confidence": "float [0,1]",
      "needs_review": "boolean"
    }
  ],
  "overall_confidence": "float [0,1] (mean of match_confidence scores)",
  "confidence_level": "high | medium | low"
}
```

- `canonical_ingredient_id` is null if no alias match was found.
- `needs_review: true` is set when: `canonical_ingredient_id` is null, `match_confidence` is below `OCR_LOW_CONFIDENCE_THRESHOLD`, or `unit` could not be resolved.
- `overall_confidence` drives the `confidence_level` thresholds (high ≥ 0.85, low < 0.70).

## Unit normalization

Convert `unit_raw` to a canonical unit using explicit constants. These constants must live in code, not comments.

```python
# Canonical unit conversion constants
MCG_PER_MG = 0.001
IU_VITAMIN_D_TO_MCG = 0.025       # 1 IU Vitamin D = 0.025 mcg
IU_VITAMIN_A_TO_MCG_RAE = 0.3    # 1 IU Vitamin A = 0.3 mcg RAE
IU_VITAMIN_E_TO_MG = 0.67        # 1 IU Vitamin E (natural) = 0.67 mg
```

- Canonical units: `mg`, `mcg`, `IU`, `g`
- If `unit_raw` maps to a recognized variant (e.g., `µg`, `μg`, `ug`, `mcg` → all map to `mcg`): resolve to canonical.
- If `unit_raw` is unrecognizable: set `unit: null`, `needs_review: true`.
- Never merge ambiguous unit conversions (e.g., do not convert IU to mg without knowing the specific ingredient).

## Alias lookup

```
ingredient_raw (cleaned string, any language)
  → case-insensitive lookup in ingredient_aliases table
      WHERE alias_text = ingredient_raw AND language_code = detected_language
  → if exact match: return canonical_ingredient_id + match_confidence = 1.0
  → if no exact match: run fuzzy match against same-language aliases
      → if fuzzy_confidence >= OCR_HIGH_CONFIDENCE_THRESHOLD: return match with confidence
      → if OCR_LOW_CONFIDENCE_THRESHOLD <= fuzzy_confidence < OCR_HIGH_CONFIDENCE_THRESHOLD: return match with needs_review: true
      → if fuzzy_confidence < OCR_LOW_CONFIDENCE_THRESHOLD: return UNMATCHED_CATALOG
```

- Lookup is case-insensitive and whitespace-normalized.
- Ambiguous names (e.g., "Vitamin B" without subtype) must not be auto-resolved to a specific canonical ID. Set `canonical_ingredient_id: null`, `needs_review: true`.
- User corrections from previous sessions are stored as `source: "user_correction"` — they are in the alias table only after curation approval.

## What this agent does NOT do

- Does not call any LLM
- Does not run caution rules or overlap detection (that is Stage 4)
- Does not write to `supplement_logs` or `nutrient_entries`
- Does not skip the human review gate — output is returned to mobile, not auto-committed

## Confidence level mapping

| `overall_confidence` | `confidence_level` | Mobile behavior |
|----------------------|-------------------|-----------------|
| ≥ 0.85 | `high` | Show result with soft "please verify" prompt |
| 0.70–0.84 | `medium` | Show "Needs review" badge; editing encouraged |
| < 0.70 | `low` | Force edit or retake; no direct save allowed |

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Upstream agent: `.claude/agents/parsing-agent.md`
- Downstream agent: `.claude/agents/analysis-engine.md`
- Skill: `.claude/skills/normalization-mapping/SKILL.md`
- Domain model (ingredient_aliases): `docs/product/domain-model.md`
- Engine rules: `docs/product/engine-rules.md`
