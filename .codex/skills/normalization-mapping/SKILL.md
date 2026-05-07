---
name: normalization-mapping
description: Build, verify, and extend the multilingual ingredient alias mapping. Ensures ingredient names in Korean, English, Japanese, and Chinese resolve correctly to canonical ingredient IDs.
---

# Normalization mapping (Codex)

Use this skill when adding new canonical ingredients, extending the alias table for a new language (KR / EN / JP / CN), validating alias coverage, or debugging a failed ingredient match.

## Source of truth

Full skill body is shared with Claude Code at [`.claude/skills/normalization-mapping/SKILL.md`](../../../.claude/skills/normalization-mapping/SKILL.md). Read that file for the full procedure, validation matrix, and common pitfalls. This stub exists so Codex sessions can find and trigger the same skill.

## When to invoke

- Adding a new canonical ingredient to `supplements_catalog`
- Adding multilingual aliases to `ingredient_aliases`
- A label scan returns `unmatched` for an ingredient the catalog should know
- The matcher's confidence drops on real-world labels
- A regulator-update changes how a nutrient is named (e.g. KDCA renames an entry)

## Always

- Add aliases for **all four languages** (KR / EN / JP / CN) when adding a new canonical, or document why a language is intentionally absent.
- Verify with `match_catalog()` that the alias resolves to the expected canonical ID at confidence ≥ 0.88 (post 2026-05-02 threshold).
- Re-run pytest after large alias batch inserts.

## References

- Canonical skill: `.claude/skills/normalization-mapping/SKILL.md`
- Engine: `backend-api/app/services/normalization.py`
- Engine rules: `docs/product/engine-rules.md`
- Domain model: `docs/product/domain-model.md`
