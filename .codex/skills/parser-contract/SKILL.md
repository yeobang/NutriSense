---
name: parser-contract
description: Define, verify, and test the I/O contract for each pipeline stage. Ensures each stage's input and output match the pipeline-contract.md definition and that golden tests cover the contract.
---

# Parser contract (Codex)

Use this skill when changing any pipeline stage's input or output shape, when adding a new test fixture, or when a stage's contract drifts from `pipeline-contract.md`.

## Source of truth

Full skill body is shared with Claude Code at [`.claude/skills/parser-contract/SKILL.md`](../../../.claude/skills/parser-contract/SKILL.md). Read that file for the contract-verification procedure. This stub exists so Codex sessions can find and trigger the same skill.

## When to invoke

- Adding a new field to any stage's input or output
- Renaming a field (any rename is a breaking change — must be versioned)
- Adding a new pipeline stage (e.g. wearable / recovery / evidence streams added 2026-05-04)
- Updating the agent-to-service mapping table in `pipeline-contract.md`
- A regression test fails because the actual code output doesn't match the documented contract

## Always

- Update `pipeline-contract.md` in the same commit as the contract change.
- Add or update a golden test fixture that pins the new shape.
- Match the agent file (`.claude/agents/<role>.md`) Input / Output sections to the contract.

## References

- Canonical skill: `.claude/skills/parser-contract/SKILL.md`
- Pipeline contract: `docs/product/pipeline-contract.md`
- Wearable / recovery contract: `docs/product/wearable-recovery-spec.md`
- Evidence library contract: `docs/product/evidence-library.md`
