---
name: parser-contract
description: Define, verify, and test the I/O contract for each pipeline stage. Ensures each stage's input and output match the pipeline-contract.md definition and that golden tests cover the contract.
type: quality
---

# Parser contract

Use this skill when adding, changing, or verifying a pipeline stage implementation. It enforces that each stage's code matches what `docs/product/pipeline-contract.md` specifies — not just in intent but in actual field shapes.

## When to use

- When implementing a new pipeline stage from spec
- When changing an existing stage's input or output shape
- When adding a new label format or language to the parsing pipeline
- Before any change to `POST /v1/ocr/normalize` request/response fields
- When a stage's test suite is sparse and needs coverage hardening

## Contract verification checklist

### For each pipeline stage

**1. Input contract**
- [ ] All required input fields are validated at the service boundary (Pydantic or equivalent)
- [ ] Null inputs produce defined behavior (error or explicit default — no silent corruption)
- [ ] No input field is read from a stage that is more than one step upstream
- [ ] Input shape matches the "Input" section of the agent file (`.claude/agents/<stage>.md`)

**2. Output contract**
- [ ] All output fields defined in the agent file are present in the actual response
- [ ] Null outputs are explicit (`null`) not omitted
- [ ] `needs_review` is set to `true` whenever the contract requires it (unmatched, low confidence, null quantity)
- [ ] `source_line` / `original_text` is always the verbatim input — never cleaned or modified
- [ ] Output shape matches the "Output" section of the agent file

**3. Stage isolation**
- [ ] The stage does not access data from a stage more than one step upstream
- [ ] The stage does not call the next stage (no chaining in a single function)
- [ ] Unit tests for this stage can run without calling any external API or database

**4. Confidence propagation**
- [ ] Per-item confidence scores are computed and passed in the output
- [ ] `overall_confidence` is correctly derived from per-item scores
- [ ] `confidence_level` correctly maps to the threshold definitions in `engine-rules.md`

## Golden test requirements

Every pipeline stage must have golden tests covering:

| Test case | Input condition | Expected output |
|-----------|----------------|-----------------|
| Happy path (Korean) | Valid ko label text | All ingredients parsed, high confidence |
| Happy path (English) | Valid en label text | All ingredients parsed, high confidence |
| Happy path (Japanese) | Valid ja label text | All ingredients parsed, high confidence |
| Happy path (Chinese) | Valid zh label text | All ingredients parsed, high confidence |
| Mixed language | Label with ko + en text | All ingredients parsed, correct canonical IDs |
| Low confidence ingredient | Ambiguous OCR text | `needs_review: true`, `match_confidence` below threshold |
| Missing quantity | Ingredient line without a number | `quantity: null`, `needs_review: true` |
| Unmatched ingredient | Name not in alias table | `canonical_ingredient_id: null`, `needs_review: true` |
| Null input | `raw_text: ""` | Empty `rows[]`, no error |
| Ambiguous name | "Vitamin B" without subtype | `canonical_ingredient_id: null`, `needs_review: true` |

## Output format

Produce a contract verification report:

```
## Parser contract report — [Stage name]
Date: YYYY-MM-DD

### Input contract
[ ] PASS / [!] FAIL: [specific field or issue]

### Output contract
[ ] PASS / [!] FAIL: [specific field or issue]

### Stage isolation
[ ] PASS / [!] FAIL: [specific coupling or issue]

### Golden test coverage
[ ] Present for all required cases
[!] Missing: [list of missing test cases]

### Verdict
[ ] Contract verified — safe to merge
[ ] Contract violations found — see above
```

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Agent files: `.claude/agents/ocr-agent.md`, `.claude/agents/parsing-agent.md`, `.claude/agents/normalization-agent.md`
- Engine rules (confidence thresholds): `docs/product/engine-rules.md`
- Skill: `.claude/skills/spec-hardening/SKILL.md`
