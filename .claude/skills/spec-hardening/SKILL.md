---
name: spec-hardening
description: Review a specification or design document for ambiguity, gaps, contradictions, and missing edge cases before implementation begins. Produces a structured findings report.
type: review
---

# Spec hardening

Use this skill before starting implementation on any new feature, pipeline stage, or API contract. The goal is to surface problems in the specification while they are cheap to fix — not after code is written.

## When to use

- Before implementing a new pipeline stage or agent
- Before writing a new API endpoint or Supabase migration
- Before a major refactor of existing logic
- When a spec references an external decision that has not been made yet
- When a spec contains "TBD", open questions, or provisional values

## What to check

### 1. Input/output completeness

- Are all input fields defined with types? Are nullability rules explicit?
- Are all output fields defined? Are error outputs defined?
- Are edge cases for null inputs specified?
- Does the spec say what happens when an upstream stage fails?

### 2. Boundary enforcement

- Does the spec violate the pipeline contract? (e.g., does a stage skip a required upstream stage?)
- Does the spec assign logic to the wrong layer? (e.g., comparison logic in the mobile app)
- Does an agent spec exceed its single responsibility?

### 3. Contradiction detection

- Does this spec contradict `docs/product/pipeline-contract.md`?
- Does this spec contradict `docs/product/engine-rules.md`?
- Does this spec introduce duplicate logic that already exists in another stage?

### 4. Medical safety

- Does any output field contain raw medical text that should be a localization key instead?
- Does any spec allow the AI agent to produce output without the required disclaimer?
- Does any spec allow the Analysis Agent to call an LLM?
- Does any spec allow the AI Agent to override a classification?

### 5. Open dependencies

- Does the spec depend on a decision that is not yet made? (e.g., unresolved blocker in `blockers.json`)
- Does the spec depend on data (e.g., alias table seed, rules file) that does not yet exist?
- Does the spec require a migration that has not been written?

### 6. Testability

- Can each stage in the spec be tested independently without calling the next stage?
- Are there defined golden test cases for the happy path and key failure paths?
- Is confidence scoring behavior defined clearly enough to write assertions?

## Output format

Produce a structured findings report:

```
## Spec hardening report — [Document name]
Date: YYYY-MM-DD

### Critical (must fix before implementation)
- [Finding]: [Specific gap or contradiction and why it matters]

### Major (should fix before implementation)
- [Finding]: [Specific gap and suggested resolution]

### Minor (can fix in parallel with implementation)
- [Finding]: [Observation]

### Open dependencies
- [Item]: [What must be decided or created before this spec is safe to implement]

### Verdict
[ ] Ready to implement
[ ] Blocked — see critical findings above
```

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Engine rules: `docs/product/engine-rules.md`
- Blockers: `.claude/state/blockers.json`
- Safety copy: `.claude/skills/safety-copy-review/SKILL.md`
