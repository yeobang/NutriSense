# Agent team playbook

<!-- Update when: a new agent role is added, a new typical flow emerges, or handoff rules change. -->

How to use the repository's **agents** and **skills** together for multi-step work. Human operators and LLM agents can follow the same map.

## Roles (see `AGENTS.md` for the full table)

### Pipeline agents (Stage 1–5)

Each pipeline agent has strict single responsibility and explicit I/O. See `docs/product/pipeline-contract.md`.

| Role | Agent file | Stage | Primary skill |
|------|------------|-------|--------------|
| OCR Agent | `.claude/agents/ocr-agent.md` | 1 | `ocr-normalization` |
| Parsing Agent | `.claude/agents/parsing-agent.md` | 2 | `parser-contract` |
| Normalization Agent | `.claude/agents/normalization-agent.md` | 3 | `normalization-mapping` |
| Analysis Agent | `.claude/agents/analysis-engine.md` | 4 | `fastapi-analysis-engine` |
| AI Assistant Agent | `.claude/agents/ai-assistant.md` | 5 | `safety-copy-review` |

### Platform agents

| Role | Agent file | Primary skill |
|------|------------|--------------|
| Mobile UI | `.claude/agents/mobile-ui.md` | `expo-ui-polish` |
| Supabase & data | `.claude/agents/supabase-data.md` | `supabase-schema-guard` |
| Safety review | `.claude/agents/safety-review.md` | `safety-copy-review` |
| QA & release | `.claude/agents/qa-release.md` | `release-readiness-check` (`.codex/skills/`) |
| Portfolio ops | `.claude/agents/portfolio-ops.md` | `docs/product/portfolio-log.md` |

## Typical flows

### New supplement or medicine label scan feature

1. **Portfolio ops** — log the decision if cross-package.
2. **OCR Agent** — Vision API language hints, confidence thresholds.
3. **Parsing Agent** — de-noise rules, structure detection for any new label format.
4. **Normalization Agent** — alias lookup updates, unit normalization if new units appear.
5. **Supabase & data** — if tables or storage buckets change.
6. **Analysis Agent** — if comparison rules or caution detection change.
7. **AI Assistant Agent** — if AI context or prompt template changes; always route through Safety review after.
8. **Mobile UI** — screens and integration.
9. **Safety review** — if health-related strings changed.
10. **QA & release** — real supplement and medicine label test per supported language on RC build.

### New supported language

1. **OCR Agent** — add language hint to Vision API call.
2. **Parsing Agent** — add de-noise rules for the new language.
3. **Normalization Agent** — alias lookup support for the new language.
4. **Supabase & data** — new `ingredient_aliases` rows for the new language.
5. **Mobile UI** — language selection hint in camera screen; display new language content in OCR review.
6. **Safety review** — if any new health copy was added.
7. **QA & release** — real supplement and medicine label test in the new language on RC build.

### New caution rule (condition, medication, or pregnancy)

1. **Analysis Agent** — add caution rule and `message_key` to rules config.
2. **Safety review** — review the `message_key` copy for medical safety; especially strict if the rule relates to medicine labels.
3. **Supabase & data** — if caution config is stored in DB.
4. **Mobile UI** — update caution display if new visual treatment needed.
5. **Portfolio ops** — log if the rule changes are cross-cutting.

### AI assistant route implementation or change

1. **Portfolio ops** — log model selection or change decision.
2. **Supabase & data** — `ai_explanations` table migration if not yet present.
3. **AI Assistant Agent** — implement or update `POST /v1/ai/explain` route, context assembly, prompt, response parsing.
4. **Safety review** — review the prompt template before deploy. No exceptions.
5. **Mobile UI** — AI assistant panel screens (recent state input, disclaimer, fallback state).
6. **QA & release** — AI gate checks: disclaimer present, no prohibited language, fallback state verified.

### Schema-only change

1. **Supabase & data** — migration, RLS, types.
2. **Analysis Agent** — if `backend-api` queries this table.
3. **AI Assistant Agent** — if context assembly queries this table.
4. **Mobile UI** — if app queries or displays this data.
5. **Portfolio ops** — log if the change affects multiple packages.

### Copy-only release

1. **Safety review** — full string pass against `.claude/skills/safety-copy-review/SKILL.md`.
2. **QA & release** — spot-check affected screens.

### Phase transition

1. Run `.claude/skills/phase-review/SKILL.md` exit gate.
2. **Portfolio ops** — log phase completion in `portfolio-log.md`.
3. **Project orchestrator** — update `current-phase.json`.

### Cross-package or multi-sprint milestone

1. **Portfolio ops** — own the sequence, log the decision, track dependencies.
2. Hand off to feature agents in documented order.

## Operating rules

- Load the **skill** that matches the task before editing code.
- Prefer **one agent focus per PR** when possible; cross-cutting PRs must state handoffs in the description.
- Product intent lives under `docs/product/`; agents must not contradict `product-vision.md`, `engine-rules.md`, or `pipeline-contract.md` without an explicit product decision logged in `portfolio-log.md`.
- `v0-nutrisense-ui-design/` is a design reference — read it for intent, implement in `nutriSenseApp/`.
- Every AI prompt template change goes through **Safety review** before deploy. No exceptions.
- Pipeline agents (Stages 1–5) must not exceed their single responsibility. If work spans two stages, use two agents in sequence.
- The app handles both **supplement and medicine labels**. Test cases and caution rules must cover both.

## Open questions

- [ ] Should portfolio-ops auto-generate a portfolio-log entry for every multi-package PR, or only on explicit request?
- [ ] PR review assignment: which agents or humans must approve what type of change?

## References

- `AGENTS.md`, `CLAUDE.md`
- `docs/product/pipeline-contract.md` — stage I/O contracts
- `docs/product/execution-phases.md` — phase model
- `docs/product/portfolio-log.md` — cross-repo decisions
- `docs/product/release-criteria.md` — QA gates
