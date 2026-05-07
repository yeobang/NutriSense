# Agents — roles and routing

NUTRISENSE product root. Primary product surface: `nutriSenseApp/` (Expo/React Native). Design reference only: `v0-nutrisense-ui-design/`. Server and data scaffolds are active in `backend-api/` and `supabase/`.

## Coding principles (load first)

Read [`docs/contributor-principles.md`](docs/contributor-principles.md) before any non-trivial work — the four rules apply to every agent runtime in this repo (Claude Code, OpenAI Codex, Gemini CLI, Cursor, etc.). Briefly: think before coding, simplicity first, surgical changes, goal-driven execution.

## Multi-tool harness

This repo is developed from Claude Code, OpenAI Codex CLI, and Gemini CLI in parallel. The harness keeps a single source of truth so work doesn't drift between tools. See [`docs/product/harness-multi-tool.md`](docs/product/harness-multi-tool.md) for the full model. Codex-specific:

- **Skills** for Codex live under [`.codex/skills/`](.codex/skills/). Some are standalone copies; the four added 2026-05-04 (`spec-hardening`, `phase-review`, `parser-contract`, `normalization-mapping`) are reference stubs that point at the canonical body in `.claude/skills/`.
- **Agent roles** are routed via the tables below. Each agent file referenced is in [`.claude/agents/`](.claude/agents/) — those files are plain markdown and are the canonical role definitions for every tool.
- **State** files are shared at [`.claude/state/`](.claude/state/). Update them after every task per the "Post-task requirements" section below.

## Autonomous orchestration

- **`project-orchestrator`** is the **root agent** for unattended or multi-turn runs: it inspects the repo (structure only), chooses **one** next step, delegates to a sub-agent, updates `.claude/state/project-state.json`, and triggers **`portfolio-writer`** to append `docs/product/portfolio-log.md`.
- **All other agents below are sub-agents** (invoked by the orchestrator or directly by humans).
- **`portfolio-curator`** complements `portfolio-writer`: the writer keeps the factual append-only log, while the curator updates `docs/portfolio/*` with Korean, evidence-based portfolio material when work has reusable product / architecture / UX / harness value.

Use this map to pick a subagent for a task. Full prompts: `.claude/agents/<id>.md`.

## Top-level pipeline agents (post 2026-05-04 pivot)

After the recovery + supplement-stack pivot, the top-level pipeline has multiple input streams that converge into the AI Condition Assistant. The OCR pipeline survives as one input stream of the supplement-stack input path.

### Recovery / wearable stream (NEW)

| Agent | File | Stage | When to use |
|--------|------|---------------|-------------|
| **Wearable Data Agent** | `wearable-data-agent.md` | R1 | Normalize HealthKit per-day rollups; compute per-user baselines; report missing signals. |
| **Recovery Analysis Agent** | `recovery-analysis-agent.md` | R2 | Deterministic recovery analyzer; emits `recovery_status`, `caution_signals[]`, `subjective_state_alignment`. Never AI. |

### Supplement stack stream (OCR pipeline preserved as a sub-feature)

| Agent | File | Stage | When to use |
|--------|------|---------------|-------------|
| **OCR Agent** | `ocr-agent.md` | S1 (sub-feature) | Raw text extraction from a label image. Used when user adds a supplement via OCR. |
| **Parsing Agent** | `parsing-agent.md` | S2 (sub-feature) | De-noise OCR text; structure detection; ingredient rows with raw quantity/unit strings. |
| **Normalization Agent** | `normalization-agent.md` | S3 | Map parsed (or manually entered) rows to canonical ingredient IDs; normalize units. |
| **Analysis Engine Agent** | `analysis-engine.md` | S4 | Deterministic stack analysis: overlap / excess / deficiency / caution against per-source rules. Never AI. |

### Evidence + safety stream (NEW)

| Agent | File | Stage | When to use |
|--------|------|---------------|-------------|
| **Evidence Agent** | `evidence-agent.md` | E1 | Author / validate / retrieve curated evidence cards. Reviewed-only retrieval into AI output. |
| **Pharmacist Review Agent** | `pharmacist-review-agent.md` | E2 | Manage review queue, route artifacts to qualified reviewers, audit state transitions. |

### Convergence

| Agent | File | Stage | When to use |
|--------|------|---------------|-------------|
| **AI Condition Assistant** | `ai-assistant.md` | C1 | Combine recovery analysis + stack analysis + profile + recent state + Evidence Library cards into a conservative, evidence-grounded explanation. Never the analyzer. |

## Platform and infrastructure agents

| Agent | File | When to use |
|--------|------|-------------|
| **Project orchestrator** | `project-orchestrator.md` | Root: inspect repo state, choose next phase action, delegate, update state files, trigger portfolio-writer. |
| **Portfolio writer** | `portfolio-writer.md` | Append-only dated entries to `docs/product/portfolio-log.md`. |
| **Portfolio curator** | `portfolio-curator.md` | Curate implementation evidence, decisions, UX rationale, and harness lessons into `docs/portfolio/*` for later Notion / portfolio / technical retrospective reuse. |
| **Mobile UI** | `mobile-ui.md` | Expo / React Native screens, navigation, components, theming, accessibility, performance on device. Owns HealthKit permission UX, daily recovery read, supplement stack screens, and the OCR review screen as a sub-feature. |
| **Supabase & data** | `supabase-data.md` | Schema, migrations, RLS policies, queries, realtime, edge functions. Owns wearable / recovery / evidence / review tables in addition to existing supplement domain. |
| **Safety review** | `safety-review.md` | Copy that could be read as medical advice, disclaimers, regulatory-sensitive UI. Now includes wearable-derived copy ("your HRV is low" framing). |
| **QA & release** | `qa-release.md` | Test plans, release checklists, store metadata, regression scope. Adds wearable-data E2E gates and recovery-flow journey gates alongside stack + OCR gates. |
| **Portfolio ops** | `portfolio-ops.md` | Cross-package decisions, sequencing multi-agent work, updating `docs/product/` canon. |

> **Note**: `ocr-matching.md` is superseded by the three split OCR-pipeline agents and is kept for historical reference only.

## Suggested handoffs

- **New "today's read" feature (recovery + stack + AI)**: Wearable Data Agent → Recovery Analysis Agent → Analysis Engine Agent → Evidence Agent (retrieve cards) → AI Condition Assistant → Mobile UI, then Safety review if user-visible strings change.
- **HealthKit signal added**: Wearable Data Agent (rollup logic) → Recovery Analysis Agent (caution signal codes) → Mobile UI (permission scope + display) → QA release (real-device test).
- **New evidence card**: Evidence Agent (author + validate) → Pharmacist Review Agent (route to reviewer) → Safety review (copy) → AI Condition Assistant (consume).
- **New supplement caution rule**: Analysis Engine Agent (rule logic) → Evidence Agent (linked card) → Pharmacist Review Agent (review caution copy) → Safety review → Mobile UI.
- **Supplement OCR enhancement (sub-feature)**: OCR Agent → Parsing Agent → Normalization Agent → Mobile UI (review screen) → QA release (real-label test).
- **New supported OCR language (sub-feature)**: OCR Agent → Parsing Agent → Normalization Agent → Supabase data (alias rows) → Mobile UI → QA release.
- **AI assistant change**: AI Condition Assistant → Evidence Agent (verify cards still apply) → Safety review → Mobile UI → QA release.
- **Schema change**: Supabase data first; then any consumer.
- **Cross-package release or major direction change**: Portfolio ops to log the decision, then feature agents in documented order.
- **Phase transition**: Run `.claude/skills/phase-review/SKILL.md` exit gate before advancing. Update `current-phase.json` via project orchestrator.

## Portfolio curator harness

- Shared playbook: [`docs/harness/portfolio-curator.md`](docs/harness/portfolio-curator.md).
- Portfolio material lives in [`docs/portfolio/`](docs/portfolio/): development journal, idea bank, technology map, and case-study outline.
- When meaningful product ideas, architecture decisions, harness patterns, UX rationale, problem-solving lessons, or portfolio-worthy implementations appear, update the relevant `docs/portfolio/*` file.
- Portfolio notes must be grounded in implementation evidence: files changed, tests or verification commands, failures encountered, resolved blockers, or product docs.
- Do not only record what changed; also capture why the decision was made when the rationale has future portfolio value.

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
4. 포트폴리오 가치가 있는 제품 아이디어, 아키텍처 결정, 하네스 패턴, UX 판단, 문제 해결 과정이 생기면 `docs/harness/portfolio-curator.md`에 따라 관련 `docs/portfolio/*` 문서 업데이트
5. 블로커가 해결됐으면 `.claude/state/blockers.json`에서 `resolved_blockers`로 이동

이 단계를 건너뛰면 다음 세션이 현재 상태를 파악할 수 없습니다.

---

# Product Direction

Direction pivot 2026-05-04 — see `docs/product/portfolio-log.md` and `docs/product/product-vision.md`. All agents follow the new direction; the OCR pipeline survives as a sub-feature, not the product identity.

NUTRISENSE is:
- A mobile-first AI **recovery + supplement-stack** assistant for active users (runners, cyclists, lifters)
- Apple HealthKit-first: sleep, heart rate, resting heart rate, HRV, workouts, optional respiration
- A supplement-stack manager with deterministic overlap / excess / deficiency / caution analysis
- Multilingual ingredient normalizer (KR/EN/JP/CN) **as a stack-input sub-feature**, including OCR for fast label entry
- Evidence-informed: explanations grounded in a curated Evidence Library and pharmacist-/expert-reviewed safety copy

NUTRISENSE is NOT:
- A diagnosis, treatment, or medication-management tool
- A supplement shopping marketplace or subscription
- A generic wellness super-app or calorie/fitness tracker
- A "label translator" — multilingual OCR is an input convenience, not the identity
- An automatic latest-paper recommender — research enters only via the curated Evidence Library

## Core output model (all agents must preserve this)

Every "today's read" surface answers:
1. **How does my body look today?** — recovery summary vs personal baseline, with uncertainty
2. **What might explain it?** — possible contributing factors, framed as candidates
3. **Does my supplement stack overlap or stand out?** — deterministic stack analysis output in plain language
4. **Should I be cautious?** — interaction / condition / medication / pregnancy / Evidence-Library-driven flags
5. **What can I check next?** — conservative practical actions, professional consultation when appropriate

Raw classification codes (`reduce` / `keep` / `consider_adding`) and raw biometric numbers are inputs to questions 1–4 — never the answer.

## Data model requirements

All data-touching agents must support these domains:

**Identity & profile**
- user profile: date of birth, gender, exercise type, exercise frequency, conditions, medications, allergies, pregnancy status, preferred reference source (kdca / nih / cns / mhlw), preferred language

**Wearable & recovery**
- wearable connections (Apple Health, future: Garmin, Strava)
- wearable daily metrics (sleep, HR, resting HR, HRV, workouts, training-load proxy, optional respiration)
- recovery summaries (per-day rollups + baseline comparisons)
- recent state log (fatigue, poor sleep, stress, soreness, low appetite)

**Supplement stack**
- supplements + supplement_items (ingredient rows with quantity / unit / daily intake / active flag)
- supplement_analysis_results (overlap / excess / deficiency / caution per analysis run)
- canonical ingredient table with multilingual aliases (KR/EN/JP/CN)
- OCR session history and image audit trail (sub-feature scope)

**Evidence & review**
- evidence_cards (topic, related_metrics, trigger_condition, claim, recommended_response, supplement_note, evidence_level, source_type, reviewed_by, review_status, last_reviewed_at)
- expert_review_queue (entries pending pharmacist/expert review)

**AI**
- ai_assistant_sessions (request context hash + response storage for audit)

Schema must be forward-compatible. Do not design one-off MVP schemas.

## AI assistant rules

AI must:
- Explain today's recovery picture against the user's baseline, with explicit uncertainty
- Surface possible contributing factors as candidates, not causes
- Walk through supplement stack overlap / excess / caution in plain language
- Suggest conservative, practical next steps (sleep / hydration / caffeine / training adjustment / stack review / professional consultation)
- Quote or paraphrase Evidence Library claims at their stated evidence_level — never invent stronger framing
- Always include the safety disclaimer

AI must NOT:
- Diagnose, treat, or prescribe
- Tell the user to start, change, or stop a medication
- Claim a single supplement will improve a biometric
- Override the deterministic recovery or stack analyzer
- Cite a paper that has not entered the curated Evidence Library

## Growth strategy

Design for:
- Daily-active retention via the recovery read (wearable data refreshes the answer every day)
- Supplement stacks that grow more accurate as users edit / OCR-confirm rows
- Evidence Library that grows topic-by-topic through pharmacist-/expert-reviewed cards
- Multilingual alias database that grows from real OCR usage and user corrections
- Personal baselines (sleep / HRV / resting HR) that mature as wearable history accumulates
