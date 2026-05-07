---
name: spec-hardening
description: Review a specification or design document for ambiguity, gaps, contradictions, and missing edge cases before implementation begins. Produces a structured findings report.
---

# Spec hardening (Gemini)

**Canonical body**: [`.claude/skills/spec-hardening/SKILL.md`](../../../.claude/skills/spec-hardening/SKILL.md). Codex stub: [`.codex/skills/spec-hardening/SKILL.md`](../../../.codex/skills/spec-hardening/SKILL.md).

## Trigger
- A new doc lands in `docs/product/` (post-pivot examples: `wearable-recovery-spec.md`, `evidence-library.md`, `pharmacist-review.md`, `healthkit-dev-build.md`, `reviewer-recruitment.md`)
- A canonical doc gets a material rewrite
- Before any implementation PR that targets a spec

## Always
- End-to-end read first
- Output structured findings (Ambiguities / Gaps / Contradictions / Missing edge cases)
- Anchor findings to section / line ranges
- Don't modify the spec yourself — produce findings for the author
