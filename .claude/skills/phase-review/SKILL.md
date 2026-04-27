---
name: phase-review
description: Gate review before advancing to the next execution phase. Verifies that all phase outputs are present, exit criteria are met, and no open blockers remain for the next phase.
type: governance
---

# Phase review

Use this skill at the end of each execution phase before setting `current-phase.json` status to `"complete"`. This is the exit gate that prevents premature phase advancement.

## When to use

- At the completion of any phase defined in `docs/product/execution-phases.md`
- When the orchestrator considers moving from Phase N to Phase N+1
- When a human or agent claims a phase is done and wants to advance

## Phase exit checklists

### Phase 0 — Audit complete

- [ ] All files in `docs/product/`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.claude/skills/` have been read
- [ ] Audit findings are written to `blockers.json` under `phase_0_findings`
- [ ] No production file edits were made during Phase 0
- [ ] `current-phase.json` is set to `{ "phase": 0, "status": "complete" }`

### Phase 1 — Docs refinement complete

- [ ] No doc in `docs/product/` contradicts `pipeline-contract.md`
- [ ] All 5 pipeline agent files have explicit **Input** and **Output** sections
- [ ] `pipeline-contract.md` exists and covers all 5 stages with I/O contracts
- [ ] `execution-phases.md` exists and Phase 2–4 are defined
- [ ] `engineering-harness.md` includes harness engineering principles and hooks system
- [ ] All 4 missing skills exist: `spec-hardening`, `parser-contract`, `normalization-mapping`, `phase-review`
- [ ] `AGENTS.md` routing table includes `ocr-agent`, `parsing-agent`, `normalization-agent`
- [ ] `blockers.json` is up to date with all known Phase 2 blockers
- [ ] No outdated direction language found in any doc (no references to dashboard-only, web-first, or domestic-only architecture)
- [ ] `current-phase.json` is set to `{ "phase": 1, "status": "complete" }`
- [ ] Portfolio log entry appended

### Phase 2 — Core pipeline complete

- [ ] All 5 API endpoints are functional: `/v1/ocr/normalize`, `/v1/supplements/log`, `/v1/analysis/run`, `/v1/analysis/:id`, `/v1/ai/explain`
- [ ] All routes use `/v1/` prefix
- [ ] `pytest` passes with no skipped integration tests
- [ ] Real label golden test passes for: Korean, English, Japanese, Chinese
- [ ] AI response always includes required disclaimer
- [ ] No pipeline contract violations (AI not performing analysis, analysis is deterministic)
- [ ] All blocking migrations deployed: `ingredient_aliases`, `ai_explanations`, `recent_state_logs`, `profiles.pregnancy_status/allergies`
- [ ] `blockers.json` B001–B006 resolved or explicitly deferred with documented rationale
- [ ] `current-phase.json` is set to `{ "phase": 2, "status": "complete" }`
- [ ] Portfolio log entry appended

### Phase 3 — UI complete

- [ ] All P0 screens from `mobile-ui.md` are implemented and device-tested
- [ ] Core flow functional end-to-end: scan → OCR review → result → AI panel → save to stack
- [ ] OCR review screen always shows Edit / Retake / Pick-from-suggestions
- [ ] AI assistant panel always shows disclaimer
- [ ] All loading, empty, and error states present on every screen
- [ ] `.claude/skills/safety-copy-review/SKILL.md` passed for all health-related strings
- [ ] No prohibited medical language in UI strings
- [ ] `current-phase.json` is set to `{ "phase": 3, "status": "complete" }`
- [ ] Portfolio log entry appended

### Phase 4 — Verification complete

- [ ] All "Must pass" items in `docs/product/release-criteria.md` are checked and passing
- [ ] `.codex/skills/release-readiness-check/SKILL.md` completed
- [ ] Critical user journeys pass on staging RC build
- [ ] All 4 OCR languages tested on RC build with real labels
- [ ] Release approver has signed off
- [ ] `current-phase.json` is set to `{ "phase": 4, "status": "complete" }`
- [ ] Portfolio log entry appended

## Output format

Produce a phase review report:

```
## Phase review — Phase N: [Name]
Date: YYYY-MM-DD
Reviewer: [agent or human name]

### Exit criteria
[X] Item — PASS
[ ] Item — FAIL: [specific reason]

### Open blockers for next phase
- B00X: [description] — [owner]

### Verdict
[ ] Phase complete — advance to Phase N+1
[ ] Phase incomplete — see failed items above
```

## On failure

If any exit criterion fails:
1. Record the failure in `blockers.json` with phase context
2. Do NOT set `current-phase.json` to `"complete"`
3. Log the finding in `docs/product/portfolio-log.md` as a dated entry
4. Assign an owner to each failing item

## References

- Phase model: `docs/product/execution-phases.md`
- State files: `.claude/state/current-phase.json`, `.claude/state/blockers.json`
- Release criteria: `docs/product/release-criteria.md`
- Pipeline contract: `docs/product/pipeline-contract.md`
- Portfolio log: `docs/product/portfolio-log.md`
