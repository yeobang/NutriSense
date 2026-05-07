# Execution phases

<!-- Update when: a phase completes, a new phase is introduced, or phase entry/exit criteria change. -->

NUTRISENSE development is organized into **isolated, sequential phases**. Each phase has a defined entry condition, a set of outputs, and an exit gate. Phases do not overlap: Phase N+1 does not begin until Phase N's exit gate is passed.

State is tracked in `.claude/state/current-phase.json` and `.claude/state/blockers.json`.

---

## Phase model

> Post 2026-05-04 pivot: Phase 2 expanded to include the recovery / wearable stream and the evidence + safety stream alongside the supplement-stack stream (which still owns the OCR sub-pipeline). Phase 3 expanded to include HealthKit permission UX, today's-recovery surfaces, and Evidence card surfaces.

```
Phase 0: Audit
  ↓ (exit: all docs reflect current reality; no outdated assumptions)
Phase 1: Docs refinement
  ↓ (exit: all structural docs complete; pipeline contract finalized; pivot reflected)
Phase 2: Core pipelines (3 streams)
  ↓ (exit: recovery + supplement-stack + evidence streams all converge into the AI Condition Assistant with tests)
Phase 3: UI (first-open scope)
  ↓ (exit: HealthKit + recovery + stack + AI + Evidence card surfaces ship release-ready)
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

## Phase 2 — Core pipelines (3 streams)

**Purpose**: Implement the full server-side three-stream pipeline:
- Recovery / wearable stream (Wearable Data Agent → Recovery Analysis Agent)
- Supplement-stack stream (OCR sub-pipeline OR manual entry → Normalization → Analysis Engine)
- Evidence + safety stream (Evidence Agent retrieval + Pharmacist Review Agent gating)
Each stage must be independently testable.

**Entry condition**: Phase 1 complete.

**Activities (recovery / wearable stream — net-new)**:
- Implement `wearable_connections`, `wearable_daily_metrics`, `recovery_summaries` migrations + RLS (B011)
- Mobile rolls up HealthKit per-day samples locally; backend ingests rollups via a new endpoint (e.g. `POST /v1/wearable/rollups`)
- Implement deterministic Recovery Analyzer at `recovery-1.0.0` per `wearable-recovery-spec.md` (B012)
- Compute per-user baselines (28-day for RHR/HRV/sleep; 7-day for training-load proxy)
- Emit caution-signal codes; never user-facing copy

**Activities (supplement-stack stream — preserved)**:
- Existing implementation: `/v1/ocr/normalize`, `/v1/supplements/log`, `/v1/analysis/run`, `/v1/analysis/preview`, `/v1/analysis/:id`, per-source rules KDCA/NIH/CNS/MHLW
- Continue catalog + alias enrichment (B006): translate the remaining unprocessed canonicals; keep adding from real OCR corrections
- OCR is now framed as the input sub-feature

**Activities (evidence + safety stream — net-new)**:
- Implement `evidence_cards`, `expert_review_queue`, `expert_review_audit`, `reviewers` migrations + RLS (B011)
- Author seed Evidence Library covering minimum topics: low_hrv, elevated_resting_hr, insufficient_sleep, training_load_increase, caffeine_and_sleep, hydration_and_electrolytes, magnesium_and_sleep, iron_and_endurance (B013)
- Identify reviewer pool (B014); push seed cards through review queue to `reviewed`
- Implement Evidence retrieval endpoint (e.g. `GET /v1/evidence/cards?topic=…&supplement_id=…`)

**Activities (convergence)**:
- AI Condition Assistant route (`POST /v1/ai/explain` already exists on Groq + Llama 3.3 70B) consumes recovery + stack + evidence outputs
- Audit-log AI request context to `ai_assistant_sessions`

**Outputs**:
- All three-stream pipelines functional and tested
- All blocking migrations deployed
- Backend pytest green; recovery analyzer + stack analyzer determinism tests pass
- Seed Evidence Library has cards in `reviewed` state for at least the listed topics
- `current-phase.json` set to `{ "phase": 2, "status": "complete" }`
- Portfolio log entry

**Exit gate**: Run `.claude/skills/phase-review/SKILL.md`. Must pass: (1) `pytest` green; (2) recovery analyzer determinism test passes; (3) AI response includes disclaimer; (4) no unreviewed Evidence card cited in any AI response; (5) no pipeline contract violations.

---

## Phase 3 — UI (first-open scope)

**Purpose**: Ship all first-open screens in `nutriSenseApp/` with production-ready quality. The first-open scope (per `product-vision.md`) is the full reading experience, not a tiny MVP.

**Entry condition**: Phase 2 complete (all backend streams functional).

**Activities**:
- Move from Expo Go to a development build / EAS Build to enable HealthKit (B010)
- Implement HealthKit permission flow (granted / partial / denied paths) and the daily HealthKit sync trigger
- Implement first-open screens from `ux-principles.md` screen inventory:
  - Home — Today's recovery (P0)
  - Recovery detail (P0)
  - AI Condition Assistant panel (P0)
  - Evidence card detail (P0)
  - Stack + Stack item detail (P0)
  - OCR sub-feature: front scan / ingredient panel / OCR review (P0 sub-feature)
  - Profile / settings with HealthKit scope management (P0)
- Wire all screens to backend endpoints
- Ensure OCR review screen always shows Edit / Retake / Pick-from-suggestions
- Ensure AI Condition Assistant panel shows disclaimer on every response and `evidence_level` on every cited card
- Handle all loading / empty / error / "not enough data yet" states
- Run `.claude/skills/safety-copy-review/SKILL.md` on all health and recovery-related strings

**Outputs**:
- All first-open screens complete and device-tested on iOS (HealthKit-enabled) and Android (recovery shown without HealthKit if not on iPhone, or future Garmin path)
- Core "today's read" flow functional end-to-end on a real Apple Watch
- `current-phase.json` set to `{ "phase": 3, "status": "complete" }`
- Portfolio log entry

**Exit gate**: Run `.claude/skills/phase-review/SKILL.md`. Must pass: (1) all first-open screens render without crash on iOS (and gracefully degrade on Android where HealthKit is unavailable); (2) disclaimer visible on all AI responses; (3) safety copy review passes for recovery + AI + caution surfaces; (4) Evidence cards always show `evidence_level`; (5) HealthKit denied path produces a working empty state.

---

## Phase 4 — Verification

**Purpose**: Confirm release readiness against `docs/product/release-criteria.md`.

**Entry condition**: Phase 3 complete.

**Activities**:
- Run `.codex/skills/release-readiness-check/SKILL.md`
- Execute full critical journey test suite (auth, profile, HealthKit permissions, today's recovery read, recovery detail, AI panel, Evidence card detail, stack add via manual + OCR, settings)
- Recovery analyzer determinism test on RC backend
- Real-label tests for the OCR sub-feature: KR + EN minimum, JP / ZH if release touches those
- Verify all "Must pass" criteria from `release-criteria.md`
- Update store metadata if required (HealthKit usage descriptions, privacy labels)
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
