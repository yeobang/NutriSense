---
name: phase-review
description: Gate review before advancing to the next execution phase. Verifies that all phase outputs are present, exit criteria are met, and no open blockers remain for the next phase.
---

# Phase review (Codex)

Use this skill before declaring a phase complete and advancing to the next phase. Runs the exit gate from `execution-phases.md`.

## Source of truth

Full skill body is shared with Claude Code at [`.claude/skills/phase-review/SKILL.md`](../../../.claude/skills/phase-review/SKILL.md). Read that file for the exit-gate checklist per phase. This stub exists so Codex sessions can find and trigger the same skill.

## When to invoke

- Before flipping `current-phase.json` from `in_progress` to `complete`
- Before merging a PR that claims a phase is finished
- When a blocker resolves and a phase becomes potentially complete
- Before any release-candidate build (Phase 4 gate)

## Always

- Read `.claude/state/current-phase.json` and `.claude/state/blockers.json` first.
- Verify against the phase-specific exit criteria in `docs/product/execution-phases.md`.
- After 2026-05-04 pivot, Phase 2 exit now requires: all three streams (recovery / supplement-stack / evidence) functional + reviewed evidence cards exist + recovery analyzer determinism passes.
- Do NOT advance the phase if even one exit criterion fails — re-open the blocker and continue Phase N.

## References

- Canonical skill: `.claude/skills/phase-review/SKILL.md`
- Phase definitions: `docs/product/execution-phases.md`
- Blockers: `.claude/state/blockers.json`
- Release criteria (Phase 4 gate): `docs/product/release-criteria.md`
