---
name: phase-review
description: Gate review before advancing to the next execution phase. Verifies that all phase outputs are present, exit criteria are met, and no open blockers remain for the next phase.
---

# Phase review (Gemini)

**Canonical body**: [`.claude/skills/phase-review/SKILL.md`](../../../.claude/skills/phase-review/SKILL.md). Codex stub: [`.codex/skills/phase-review/SKILL.md`](../../../.codex/skills/phase-review/SKILL.md).

## Trigger
- Before flipping `current-phase.json` from `in_progress` to `complete`
- Before any release-candidate build
- When a blocker resolves and a phase becomes potentially complete

## Always
- Read `.claude/state/current-phase.json` and `.claude/state/blockers.json` first
- Verify against the phase-specific exit criteria in `execution-phases.md`
- Post-pivot Phase 2 exit requires all three streams functional + recovery determinism + reviewed Evidence cards
