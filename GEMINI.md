# Gemini CLI — NUTRISENSE repository context

This file is the entry point Gemini CLI loads automatically (`GEMINI.md` is its conventional context file). NUTRISENSE is a multi-tool repo — the same project context is also wired into `CLAUDE.md` (Claude Code) and `AGENTS.md` (OpenAI Codex). All three reference the same canonical sources below.

## Coding principles (load first)

Read [`docs/contributor-principles.md`](docs/contributor-principles.md) before any non-trivial work. Four short rules:
1. **Think before coding** — surface assumptions and tradeoffs; ask if unclear.
2. **Simplicity first** — minimum code; no speculative abstractions.
3. **Surgical changes** — every changed line must trace to the user's request.
4. **Goal-driven execution** — define a verification checkpoint for each step.

## Project context

For repository layout, package boundaries, working agreements, agent routing, and product definition, read these in order:

1. **`CLAUDE.md`** — repository layout, working agreements (small reviewable changes, schema/UI/pipeline/safety routing, state-update obligations), and the **Product Definition: NUTRISENSE** at the bottom (vision, flow, output model, AI assistant role, UX rules, release quality).
2. **`AGENTS.md`** — agent role definitions and routing table (which sub-agent owns which work).
3. **`docs/product/`** — product canon (vision, system-architecture, engine-rules, pipeline-contract, ux-principles, api-contracts, portfolio-log).
4. **`docs/harness/portfolio-curator.md`** — shared Portfolio Curator playbook for turning implementation evidence into portfolio-ready material.
5. **`docs/portfolio/`** — Korean portfolio source material: development journal, idea bank, technology map, and case-study outline.

`CLAUDE.md` is the most useful single file to read — it is structured for any LLM agent runtime, not just Claude Code, despite the filename.

## Multi-tool harness

This repo is developed from Claude Code, OpenAI Codex CLI, and Gemini CLI. To keep all three in sync there is a single source of truth for principles, agent roles, skills, and state. See [`docs/product/harness-multi-tool.md`](docs/product/harness-multi-tool.md) for the full model. Quick summary for Gemini:

- **Skills** for Gemini CLI live under [`.gemini/skills/`](.gemini/skills/) as thin stubs. The full body of each skill is in [`.claude/skills/`](.claude/skills/) — follow the link in the stub.
- **Agent roles** are indexed under [`.gemini/agents/README.md`](.gemini/agents/README.md). Each entry points at the canonical agent file in `.claude/agents/`.
- **State** files (`current-phase.json`, `blockers.json`, `project-state.json`, `session-brief.md`) are shared at [`.claude/state/`](.claude/state/) regardless of which tool reads them.
- **Portfolio log** is shared at [`docs/product/portfolio-log.md`](docs/product/portfolio-log.md). Append entries here from any tool.
- **Portfolio curator** material lives under [`docs/portfolio/`](docs/portfolio/). Update it when meaningful product ideas, architecture decisions, UX rationale, harness lessons, or problem-solving evidence should be preserved for later Notion / portfolio / technical retrospective reuse.

## Tool-specific notes for Gemini CLI

- The repo uses `cloudflared` to expose the FastAPI backend during dev (`backend-api/start.bat`). Public URL rotates per restart and is wired into `nutriSenseApp/.env.local` as `EXPO_PUBLIC_BACKEND_API_URL`.
- The OCR pipeline (Stage 1) currently calls **Gemini 2.5 Flash** as the primary VLM (`backend-api/app/services/gemini_extractor.py`). Free tier on this project key is ~20 RPD — keep that in mind if you are about to exhaust the daily budget on test calls.
- The AI assistant text generation (Stage 5) uses **Groq + Llama 3.3 70B** (`backend-api/app/services/ai_service.py`), not Gemini text. If you change provider, update both call sites in that file.

## What NOT to do

- Do not skip pipeline stages. Stage definitions and I/O contracts are in `docs/product/pipeline-contract.md`.
- Do not embed analysis or comparison logic in the mobile app. Stage 4 (analysis) is server-side only.
- Do not surface raw classification codes (`reduce`/`keep`/`consider_adding`) directly to users — the mobile app translates them into the five-question primary output (see `CLAUDE.md` § Primary Output Model).
- Do not write health-related copy without running `safety-copy-review` (or its equivalent in your toolchain).
