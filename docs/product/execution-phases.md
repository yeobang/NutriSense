# Execution phases

<!-- Update when: a phase completes, a new phase is introduced, or phase entry/exit criteria change. -->

NUTRISENSE development is organized into **isolated, sequential phases**. Each phase has a defined entry condition, a set of outputs, and an exit gate. Phases do not overlap: Phase N+1 does not begin until Phase N's exit gate is passed.

State is tracked in `.claude/state/current-phase.json` and `.claude/state/blockers.json`.

---

## Phase model

```
Phase 0: Audit
  ↓ (exit: all docs reflect current reality; no outdated assumptions)
Phase 1: Docs refinement
  ↓ (exit: all structural docs complete; pipeline contract finalized)
Phase 2: Core pipeline
  ↓ (exit: OCR → Parsing → Normalization → Analysis → AI routes functional with tests)
Phase 3: UI
  ↓ (exit: all MVP screens ship; scan → result → AI flow is release-ready)
Phase 4: Verification
  ↓ (exit: release criteria in docs/product/release-criteria.md fully pass)
```

---

## Phase 0 — Audit

**Purpose**: Establish a true picture of the current repository state before any changes.

**Entry condition**: Always runnable. No prerequisites.

**Activities**:
- Read all docs in `docs/product/`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`
- Identify outdated assumptions, stale references, missing sections
- Read `.claude/state/project-state.json` and `docs/product/portfolio-log.md`
- Do NOT edit files — only observe and record

**Outputs**:
- Audit findings recorded in `blockers.json` under `phase_0_findings`
- `current-phase.json` set to `{ "phase": 0, "status": "complete" }`

**Exit gate**: Audit findings are written. At least one human or agent has reviewed the findings. No edits to production docs during this phase.

---

## Phase 1 — Docs refinement

**Purpose**: Bring all structural documents into alignment with the new product direction and harness engineering model. No production code changes.

**Entry condition**: Phase 0 complete.

**Activities**:
- Rewrite outdated sections identified in Phase 0 audit
- Introduce harness engineering principles (see `docs/product/engineering-harness.md`)
- Finalize the pipeline contract (`docs/product/pipeline-contract.md`)
- Introduce or update agent files to enforce strict I/O separation
- Create missing skills
- Update `AGENTS.md` routing table

**Outputs**:
- All `docs/product/` files consistent with new direction
- All 5 pipeline agents defined with explicit I/O
- `pipeline-contract.md` present and complete
- 4 missing skills created
- `current-phase.json` set to `{ "phase": 1, "status": "complete" }`
- Portfolio log entry for phase completion

**Exit gate**: Run `.claude/skills/phase-review/SKILL.md`. Must pass: (1) no doc contradicts `pipeline-contract.md`; (2) all agent files have Input/Output sections; (3) no outdated direction language found.

---

## Phase 2 — Core pipeline

**Purpose**: Implement the full server-side pipeline: OCR → Parsing → Normalization → Analysis → AI. Each stage must be independently testable.

**Entry condition**: Phase 1 complete.

**Activities**:
- Implement or verify each backend-api service module maps to exactly one pipeline stage
- Ensure `/v1/ocr/normalize`, `/v1/analysis/run`, `/v1/analysis/:id`, `/v1/ai/explain` are all functional
- Add `/v1/` prefix to all routes (blocking item from `api-contracts.md`)
- Implement missing migrations: `ingredient_aliases`, `ai_explanations`, `recent_state_logs`, `profiles.pregnancy_status/allergies`
- Validate OCR pipeline with real labels in all 4 supported languages
- Implement AI assistant route (`POST /v1/ai/explain`) with Claude API

**Outputs**:
- All 5 pipeline endpoints functional and tested
- All blocking migrations deployed
- Golden test fixtures for all 4 OCR languages passing
- `current-phase.json` set to `{ "phase": 2, "status": "complete" }`
- Portfolio log entry

**Exit gate**: Run `.claude/skills/phase-review/SKILL.md`. Must pass: (1) `pytest` green with no skipped integration tests; (2) real label test passes for ko/en/ja/zh; (3) AI response includes required disclaimer; (4) no pipeline contract violations.

---

## Phase 3 — UI

**Purpose**: Ship all MVP screens in `nutriSenseApp/` with production-ready quality.

**Entry condition**: Phase 2 complete (all backend routes functional).

**Activities**:
- Implement or polish all P0 screens from `mobile-ui.md` screen inventory
- Wire all screens to live backend endpoints
- Ensure OCR review screen always shows Edit / Retake / Pick-from-suggestions
- Ensure AI assistant panel shows disclaimer on every response
- Handle all loading, empty, and error states
- Run `.claude/skills/safety-copy-review/SKILL.md` on all health-related strings

**Outputs**:
- All P0 screens complete and device-tested
- Core scan → OCR review → result → AI panel → save flow functional end-to-end
- `current-phase.json` set to `{ "phase": 3, "status": "complete" }`
- Portfolio log entry

**Exit gate**: Run `.claude/skills/phase-review/SKILL.md`. Must pass: (1) all P0 screens render without crash on iOS and Android; (2) disclaimer visible on all AI responses; (3) safety copy review passes; (4) no prohibited medical language in UI strings.

---

## Phase 4 — Verification

**Purpose**: Confirm release readiness against `docs/product/release-criteria.md`.

**Entry condition**: Phase 3 complete.

**Activities**:
- Run `.codex/skills/release-readiness-check/SKILL.md`
- Execute full critical journey test suite (auth, profile, scan, manual entry, result, AI, stack, settings)
- Run real-label tests in all 4 OCR languages on RC build
- Verify all "Must pass" criteria from `release-criteria.md`
- Update store metadata if required
- Confirm feature flags set for production

**Outputs**:
- Signed-off release candidate
- `current-phase.json` set to `{ "phase": 4, "status": "complete" }`
- Portfolio log entry with release version and owner sign-off

**Exit gate**: All "Must pass" items in `docs/product/release-criteria.md` are checked. Release approver signs off.

---

## Phase state contract

At the start of each phase, the orchestrator must:
1. Read `current-phase.json` — confirm entry condition is met
2. Read `blockers.json` — confirm no open blockers for this phase
3. Set `current-phase.json` → `status: "in_progress"` before starting work
4. Update `blockers.json` with any blockers discovered during the phase
5. Set `current-phase.json` → `status: "complete"` only after the exit gate passes
6. Append a portfolio log entry via `portfolio-writer`

---

## References

- State files: `.claude/state/current-phase.json`, `.claude/state/blockers.json`, `.claude/state/project-state.json`
- Phase review skill: `.claude/skills/phase-review/SKILL.md`
- Release criteria: `docs/product/release-criteria.md`
- Orchestrator: `.claude/agents/project-orchestrator.md`
- Portfolio log: `docs/product/portfolio-log.md`
