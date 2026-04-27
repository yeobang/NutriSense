---
name: normalization-mapping
description: Build, verify, and extend the multilingual ingredient alias mapping. Ensures ingredient names in Korean, English, Japanese, and Chinese resolve correctly to canonical ingredient IDs.
type: data-quality
---

# Normalization mapping

Use this skill when adding new canonical ingredients, extending the alias table for a new language, validating alias coverage, or debugging a failed ingredient match.

## When to use

- When adding new canonical ingredients to the `supplement_catalog`
- When adding aliases for an existing canonical ingredient (new language or variant)
- When a user correction reveals a missing or wrong alias
- When a new OCR golden test fails due to a missing alias
- Before MVP launch to verify minimum alias coverage for the most common supplement ingredients

## Alias table structure

Each row in `ingredient_aliases` maps one alias string in one language to one canonical ingredient ID.

```
ingredient_aliases
  id                  UUID
  canonical_ingredient_id  UUID → supplements_catalog.id
  language_code       ko | en | ja | zh
  alias_text          string (case-insensitive lookup; whitespace-normalized)
  source              curated | user_correction | ocr_derived
  created_at          timestamp
```

One canonical ingredient may (and should) have multiple aliases per language. Example for Vitamin C:

| language_code | alias_text |
|--------------|-----------|
| en | Vitamin C |
| en | ascorbic acid |
| en | L-ascorbic acid |
| ko | 비타민 C |
| ko | 아스코르브산 |
| ko | 비타민씨 |
| ja | ビタミンC |
| ja | アスコルビン酸 |
| zh | 维生素C |
| zh | 抗坏血酸 |

## Adding a new canonical ingredient

1. Insert a row into `supplements_catalog`:
   - `name`: English canonical name (this is the internal identifier — do not change after creation)
   - `category`: `vitamin | mineral | herb | amino_acid | fatty_acid | probiotic | other`
   - `unit`: canonical unit (`mg | mcg | IU | g`)
   - `reference_url`: NIH ODS or EFSA source URL

2. Insert alias rows into `ingredient_aliases` for all supported languages:
   - At minimum: one `en` alias (the canonical name itself)
   - For MVP completeness: at least one `ko` alias
   - Add `ja` and `zh` aliases from verified official sources (not translation APIs)

3. Run the normalization golden tests to confirm the new ingredient resolves correctly.

## Adding aliases for an existing ingredient

1. Confirm the `canonical_ingredient_id` exists in `supplements_catalog`.
2. Check that the alias does not already exist (case-insensitive).
3. Insert with `source: "curated"`.
4. Run the golden test for the alias's language.

## User correction flow

User corrections from the mobile OCR review screen are stored with `source: "user_correction"`. They are NOT automatically promoted to `curated`.

Review queue process:
1. An agent or human reviews `user_correction` rows periodically.
2. If the correction is verified as correct: update `source` to `curated`.
3. If the correction is wrong or ambiguous: delete the row.
4. Never auto-promote `user_correction` rows without review.

## Coverage verification checklist

Run this before MVP launch:

- [ ] All 8 provisional nutrients in `1.0.0.json` have aliases in all 4 languages (ko/en/ja/zh)
- [ ] Each alias set includes at least 2 variants per language (canonical name + most common OCR variant)
- [ ] Korean aliases include both Hangul and any common romanized variants seen on real labels
- [ ] Japanese aliases cover both katakana and kanji variants where applicable
- [ ] Chinese aliases cover both Simplified and Traditional variants for each ingredient
- [ ] Golden tests pass for all 4 OCR languages against the current alias table

## Common mapping pitfalls

| Pitfall | Example | Correct handling |
|---------|---------|-----------------|
| Same ingredient, different B-vitamin number | "Vitamin B" vs "Vitamin B6" | Do NOT merge. Keep separate canonical IDs. |
| IU conversion differs per ingredient | IU → mcg is different for Vitamin D vs Vitamin A | Check ingredient before applying conversion constant |
| Korean product uses English name | Label says "Vitamin D3" in Korean-primary product | Add English alias to ko-context entries |
| Traditional/Simplified confusion in Chinese | 維生素C vs 维生素C | Both must be in the alias table |
| OCR drops whitespace | "비타민C" vs "비타민 C" | Both variants must be in the alias table |

## References

- Normalization Agent: `.claude/agents/normalization-agent.md`
- Domain model (ingredient_aliases): `docs/product/domain-model.md`
- Engine rules (alias lookup): `docs/product/engine-rules.md`
- Skill: `.claude/skills/parser-contract/SKILL.md`
