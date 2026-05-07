---
name: parser-contract
description: Define, verify, and test the I/O contract for each pipeline stage. Ensures each stage's input and output match the pipeline-contract.md definition and that golden tests cover the contract.
---

# Parser contract (Gemini)

**Canonical body**: [`.claude/skills/parser-contract/SKILL.md`](../../../.claude/skills/parser-contract/SKILL.md). Codex stub: [`.codex/skills/parser-contract/SKILL.md`](../../../.codex/skills/parser-contract/SKILL.md).

## Trigger
- Pipeline stage I/O change (any field add / rename / type change)
- New stage added (e.g. wearable / recovery / evidence streams added 2026-05-04)
- Agent-to-service mapping table update in `pipeline-contract.md`

## Always
- Update `pipeline-contract.md` and the agent file in the same commit as the code
- Add or update a golden test fixture pinning the new shape
