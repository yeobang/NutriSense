# Agents — roles and routing

NUTRISENSE product root. Primary product surface: `nutriSenseApp/` (Expo/React Native). Design reference only: `v0-nutrisense-ui-design/`. Server and data scaffolds are active in `backend-api/` and `supabase/`.

## Autonomous orchestration

- **`project-orchestrator`** is the **root agent** for unattended or multi-turn runs: it inspects the repo (structure only), chooses **one** next step, delegates to a sub-agent, updates `.claude/state/project-state.json`, and triggers **`portfolio-writer`** to append `docs/product/portfolio-log.md`.
- **All other agents below are sub-agents** (invoked by the orchestrator or directly by humans).

Use this map to pick a subagent for a task. Full prompts: `.claude/agents/<id>.md`.

## Pipeline agents (Stage 1–5)

These agents map directly to the pipeline defined in `docs/product/pipeline-contract.md`. Each has strict input/output contracts and single responsibility.

| Agent | File | Pipeline stage | When to use |
|--------|------|---------------|-------------|
| **OCR Agent** | `ocr-agent.md` | Stage 1 | Raw text extraction from label image via Google Cloud Vision API only. |
| **Parsing Agent** | `parsing-agent.md` | Stage 2 | De-noise raw OCR text; detect label structure; extract ingredient rows with raw quantity/unit strings. |
| **Normalization Agent** | `normalization-agent.md` | Stage 3 | Map parsed rows to canonical ingredient IDs; normalize units; produce confidence scores. |
| **Analysis Agent** | `analysis-engine.md` | Stage 4 | Deterministic overlap/excess/caution detection. Never calls an LLM. |
| **AI Assistant Agent** | `ai-assistant.md` | Stage 5 | Contextual AI explanation of analysis output using user profile + stack + recent state. Never overrides classifications. |

## Platform and infrastructure agents

| Agent | File | When to use |
|--------|------|-------------|
| **Project orchestrator** | `project-orchestrator.md` | Root: inspect repo state, choose next phase action, delegate, update state files, trigger portfolio-writer. |
| **Portfolio writer** | `portfolio-writer.md` | Append-only dated entries to `docs/product/portfolio-log.md`. |
| **Mobile UI** | `mobile-ui.md` | Expo/React Native screens, navigation, components, theming, accessibility, performance on device. Prioritize the scan → OCR review → AI result flow. |
| **Supabase & data** | `supabase-data.md` | Schema, migrations, RLS policies, queries, realtime, edge functions touching the database. |
| **Safety review** | `safety-review.md` | Copy that could be read as medical advice, disclaimers, regulatory-sensitive UI. |
| **QA & release** | `qa-release.md` | Test plans, release checklists, store metadata, regression scope before ship. |
| **Portfolio ops** | `portfolio-ops.md` | Cross-package decisions, sequencing multi-agent work, updating `docs/product/` canon. |

> **Note**: `ocr-matching.md` has been superseded by the three split pipeline agents above (ocr-agent, parsing-agent, normalization-agent). It is kept for historical reference only.

## Suggested handoffs

- **New label scan feature (UI + pipeline + AI)**: OCR Agent → Parsing Agent → Normalization Agent → Analysis Agent → AI Assistant Agent → Mobile UI, then Safety review if user-visible strings change.
- **New supported language**: OCR Agent (language hints) → Parsing Agent (de-noise rules) → Normalization Agent (alias table) → Supabase data (ingredient_aliases rows) → Mobile UI (language selection UX) → QA release (real label test).
- **New caution rule**: Analysis Agent → Supabase data (if config stored in DB) → Safety review → Mobile UI (display update).
- **AI assistant change**: AI Assistant Agent → Safety review → Mobile UI → QA release.
- **Schema change**: Supabase data first; then any consumer in Analysis Agent, AI Assistant Agent, or Mobile UI.
- **Cross-package release or major direction change**: Portfolio ops to log the decision, then feature agents in documented order.
- **Phase transition**: Run `.claude/skills/phase-review/SKILL.md` exit gate before advancing. Update `current-phase.json` via project orchestrator.

## Product-root boundaries

- `nutriSenseApp/` is the only production client surface today.
- `backend-api/` owns server-side OCR normalization, ingredient standardization, overlap/caution rules, and the AI assistant route. It does not embed persistent state — Supabase is the store.
- `supabase/` owns schema, RLS, seeds, and storage policy. Treat migrations as the persistence source of truth.
- `v0-nutrisense-ui-design/` is visual reference only. Do not treat its Next.js code, local Supabase helpers, or deploy settings as production architecture.

## Repo entry points

- **현재 상태 요약 (먼저 읽기)**: `.claude/state/session-brief.md`
- Project-specific instructions: `CLAUDE.md`
- Product intent: `docs/product/`
- Claude skill playbooks: `.claude/skills/*/SKILL.md`
- Codex skill playbooks: `.codex/skills/*/SKILL.md`

## Post-task requirements (모든 에이전트 필수)

코드 변경, 화면 추가, 엔드포인트 추가, 또는 제품 동작에 영향을 주는 모든 작업 완료 후 반드시 다음 세 단계를 실행하고 응답을 끝내야 합니다:

1. `.claude/state/project-state.json` → `last_completed_step` 업데이트 (date, owner, 변경 요약)
2. `.claude/state/session-brief.md` → "마지막으로 완료한 작업"과 "다음으로 해야 할 작업" 업데이트
3. `docs/product/portfolio-log.md` → `### YYYY-MM-DD — 제목` 형식으로 엔트리 추가 (Decision, Rationale, Owner, Links)
4. 블로커가 해결됐으면 `.claude/state/blockers.json`에서 `resolved_blockers`로 이동

이 단계를 건너뛰면 다음 세션이 현재 상태를 파악할 수 없습니다.

---

# Product Direction

All agents must follow the product definition in `docs/product/product-vision.md`.

NUTRISENSE is:
- A mobile-first AI supplement and label assistant
- A photo-first multilingual label interpreter (Korean, English, Japanese, Chinese)
- A stack overlap and caution detector
- A contextual AI assistant for practical safety guidance

NUTRISENSE is NOT:
- A supplement shopping marketplace
- A general wellness super-app
- A calorie or fitness tracker
- A diagnosis or treatment tool
- A product claiming medical certainty

## Core output model (all agents must preserve this)

Every result surface answers:
1. What is this? (label summary, translated/standardized)
2. What matters? (key ingredients)
3. Does it overlap? (comparison against current stack)
4. Should I be cautious? (excess, conflict, caution flags)
5. What next? (AI-guided practical actions)

## Data model requirements

All data-touching agents must support:
- user profile: age, sex, conditions, medications, allergies, pregnancy status
- current supplement stack with ingredient rows
- OCR session history and image audit trail
- canonical ingredient table with multilingual aliases (Korean, English, Japanese, Chinese)
- recent state log (fatigue, poor sleep, stress, stomach discomfort)
- AI assistant request/response storage

Schema must be forward-compatible. Do not design one-off MVP schemas.

## AI assistant rules

AI must:
- Explain extracted label contents
- Clarify overlap and caution results in plain language
- Consider user profile, current stack, conditions, medications, recent state
- Suggest practical next steps
- Be concise, empathetic, and explicit about uncertainty

AI must NOT:
- Act as a diagnosis tool
- Prescribe medications or treatments
- Override the deterministic comparison engine
- Claim medical certainty

## Growth strategy

Design for:
- user retention through useful, recurring scan interactions
- supplement logs that grow in accuracy over time
- multilingual alias database that grows from real usage
- personal context that improves AI relevance over time
