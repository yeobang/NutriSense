---
name: normalization-mapping
description: Build, verify, and extend the multilingual ingredient alias mapping. Ensures ingredient names in Korean, English, Japanese, and Chinese resolve correctly to canonical ingredient IDs.
---

# Normalization mapping (Gemini)

**Canonical body**: [`.claude/skills/normalization-mapping/SKILL.md`](../../../.claude/skills/normalization-mapping/SKILL.md). Codex stub: [`.codex/skills/normalization-mapping/SKILL.md`](../../../.codex/skills/normalization-mapping/SKILL.md).

## Trigger
- Adding a canonical ingredient to `supplements_catalog`
- Adding aliases to `ingredient_aliases` (KR / EN / JP / CN)
- Investigating a failed match (matcher returns `unmatched` or wrong canonical)

## Always
- All four languages covered when adding a canonical, OR a documented reason for omission
- Fuzzy threshold ≥ 0.88 confidence on resolution
- Re-run pytest after batch alias inserts
