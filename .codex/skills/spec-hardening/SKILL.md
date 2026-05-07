---
name: spec-hardening
description: Review a specification or design document for ambiguity, gaps, contradictions, and missing edge cases before implementation begins. Produces a structured findings report.
---

# Spec hardening (Codex)

Use this skill when a new specification document lands (or an existing one is materially revised) and before any code is written against it. Catches ambiguity early.

## Source of truth

Full skill body is shared with Claude Code at [`.claude/skills/spec-hardening/SKILL.md`](../../../.claude/skills/spec-hardening/SKILL.md). Read that file for the structured findings format and review questions. This stub exists so Codex sessions can find and trigger the same skill.

## When to invoke

- A new doc lands in `docs/product/` (e.g. `wearable-recovery-spec.md`, `evidence-library.md`, `pharmacist-review.md` added 2026-05-04)
- An existing canonical doc is materially rewritten
- Before an implementation PR that targets a spec
- When a contract feels under-specified ("what happens if X?")

## Always

- Read the spec doc end-to-end first. No partial-read reviews.
- Output a structured findings report with sections: **Ambiguities**, **Gaps**, **Contradictions**, **Missing edge cases**.
- Anchor each finding to a section / line range so the spec author can act on it directly.
- Do NOT modify the spec yourself — produce the findings, let the author choose to amend.

## References

- Canonical skill: `.claude/skills/spec-hardening/SKILL.md`
- Active specs that should always pass spec-hardening before code lands:
  - `docs/product/wearable-recovery-spec.md`
  - `docs/product/evidence-library.md`
  - `docs/product/pharmacist-review.md`
  - `docs/product/pipeline-contract.md`
