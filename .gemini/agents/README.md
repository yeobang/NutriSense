# `.gemini/agents/` — Gemini CLI agent index

Agent role definitions are **canonically authored under `.claude/agents/<role>.md`**. They are plain markdown — any agent runtime (Claude Code, OpenAI Codex via AGENTS.md, Gemini CLI via this index) can read them.

This directory exists as a Gemini-CLI-friendly **index** of the agent roster. Each entry below points to the canonical file. To add a new agent: author it under `.claude/agents/`, then optionally add an entry here.

## Recovery / wearable stream (post 2026-05-04 pivot)

- [`wearable-data-agent`](../../.claude/agents/wearable-data-agent.md) — HealthKit ingestion, per-day rollups, baselines, missing-signals report
- [`recovery-analysis-agent`](../../.claude/agents/recovery-analysis-agent.md) — deterministic recovery analyzer; emits `recovery_status` + `caution_signals[]`

## Supplement-stack stream (OCR sub-pipeline preserved)

- [`ocr-agent`](../../.claude/agents/ocr-agent.md) — Stage S1 (sub-feature): VLM / Vision API call wrapper
- [`parsing-agent`](../../.claude/agents/parsing-agent.md) — Stage S2 (sub-feature): de-noise, structure detection
- [`normalization-agent`](../../.claude/agents/normalization-agent.md) — Stage S3: canonical ID resolution, multilingual alias matching
- [`analysis-engine`](../../.claude/agents/analysis-engine.md) — Stage S4: deterministic stack comparison engine

## Evidence + safety stream

- [`evidence-agent`](../../.claude/agents/evidence-agent.md) — author / validate / retrieve curated evidence cards
- [`pharmacist-review-agent`](../../.claude/agents/pharmacist-review-agent.md) — review queue, routing, audit log

## Convergence + platform

- [`ai-assistant`](../../.claude/agents/ai-assistant.md) — AI Condition Assistant; combines all three streams into the user-facing read
- [`mobile-ui`](../../.claude/agents/mobile-ui.md) — Expo / React Native screens (HealthKit, recovery, AI panel, evidence detail, stack, OCR review)
- [`supabase-data`](../../.claude/agents/supabase-data.md) — schema, migrations, RLS
- [`safety-review`](../../.claude/agents/safety-review.md) — health-related copy review
- [`qa-release`](../../.claude/agents/qa-release.md) — release gates including HealthKit / recovery / evidence E2E
- [`project-orchestrator`](../../.claude/agents/project-orchestrator.md) — root agent for autonomous orchestration
- [`portfolio-writer`](../../.claude/agents/portfolio-writer.md) — append-only `portfolio-log.md` writer
- [`portfolio-curator`](../../.claude/agents/portfolio-curator.md) — Korean, evidence-based `docs/portfolio/*` curator
- [`portfolio-ops`](../../.claude/agents/portfolio-ops.md) — cross-package decisions

## Superseded

- [`ocr-matching`](../../.claude/agents/ocr-matching.md) — historical reference only; replaced by ocr-agent + parsing-agent + normalization-agent
