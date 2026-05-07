# Multi-tool harness — Claude Code / OpenAI Codex / Gemini CLI

> Created 2026-05-04. NUTRISENSE is built and maintained from multiple AI coding tools. This document captures how the harness (entry files, principles, agents, skills, state) stays consistent across all of them so that work done from one tool doesn't drift from work done in another.

## Why a multi-tool harness

The user develops with a mix of:
- **Claude Code** (Anthropic) — sub-agent orchestration, skills, multi-turn refactors
- **OpenAI Codex CLI** — focused implementation work, AGENTS.md routing
- **Gemini CLI** (Google) — quick lookups, doc edits, light coding

Each tool has its own entry-file convention and its own runtime mechanics. The product canon — what NUTRISENSE is, how the pipeline works, what the safety rules are — must NOT live in three independent copies that drift. The harness solves this by keeping a single source of truth and giving each tool a thin entry point that points at it.

## Single source of truth

| Asset | Canonical location | Why |
|---|---|---|
| Coding principles (Karpathy 4 rules) | [`docs/contributor-principles.md`](../contributor-principles.md) | One file, three entry points reference it |
| Product canon | [`docs/product/`](.) | Vision, architecture, pipeline, engine rules, recovery / evidence / review specs all live here |
| Agent role definitions | [`.claude/agents/*.md`](../../.claude/agents/) | Plain markdown, tool-agnostic. Codex routing tables and Gemini agent index point at these files. |
| Skill bodies | [`.claude/skills/<name>/SKILL.md`](../../.claude/skills/) | Canonical skill content. Codex / Gemini stubs delegate to these. |
| State files | [`.claude/state/`](../../.claude/state/) | `project-state.json`, `current-phase.json`, `blockers.json`, `session-brief.md`. Tool-agnostic JSON / markdown. |
| Portfolio decisions | [`docs/product/portfolio-log.md`](portfolio-log.md) | One log; every tool appends to it. |
| Portfolio curation | [`docs/harness/portfolio-curator.md`](../harness/portfolio-curator.md), [`docs/portfolio/`](../portfolio/) | Korean, evidence-based portfolio source material curated from real implementation work. |

## Per-tool entry points

| Tool | Entry file | What it does |
|---|---|---|
| Claude Code | [`/CLAUDE.md`](../../CLAUDE.md) | Auto-loaded. References `docs/contributor-principles.md`, lists working agreements, contains Product Definition section. |
| OpenAI Codex | [`/AGENTS.md`](../../AGENTS.md) | Auto-loaded. References `docs/contributor-principles.md`, contains agent routing table + Product Direction block. |
| Gemini CLI | [`/GEMINI.md`](../../GEMINI.md) | Auto-loaded. References `docs/contributor-principles.md`, points at CLAUDE.md / AGENTS.md / docs canon. |
| Cursor | (not yet wired) | Add `.cursorrules` or `.cursor/rules/*.mdc` referencing the same docs when a session needs it. |
| Aider | (not yet wired) | Add `CONVENTIONS.md` or `.aider.conf.yml` referencing the same docs when a session needs it. |

## Per-tool harness directories

| Directory | Tool | What lives here |
|---|---|---|
| `.claude/agents/` | Claude Code | **Canonical** agent role files |
| `.claude/skills/` | Claude Code | **Canonical** skill SKILL.md files |
| `.claude/state/` | Claude Code | **Canonical** state files (tool-agnostic content; the directory just happens to be under `.claude/`) |
| `.codex/skills/` | OpenAI Codex | Standalone skill copies (existing convention; thin reference stubs added 2026-05-04 for spec-hardening / phase-review / parser-contract / normalization-mapping) |
| `.gemini/skills/` | Gemini CLI | **Reference stubs** that point at the canonical `.claude/skills/<name>/SKILL.md` |
| `.gemini/agents/README.md` | Gemini CLI | **Index** of agent roles pointing at `.claude/agents/<role>.md` |

## Why `.claude/state/` is shared, not duplicated

State files are JSON / markdown describing project status. They are read by ANY agent (regardless of tool) to know what's done, what's blocked, what phase the project is in. Duplicating them across `.claude/state/` and `.codex/state/` and `.gemini/state/` would be a guaranteed drift surface. The location is `.claude/state/` for historical reasons — the content is tool-agnostic.

Every tool's entry file should treat `.claude/state/` as canonical, regardless of which tool is reading.

## Cross-tool invariants

These must hold regardless of which tool is editing the repo:

1. **Coding principles.** Every agent must read `docs/contributor-principles.md` before non-trivial work. Each entry file points at it.
2. **Product canon.** The product is what `docs/product/product-vision.md` says it is. Any agent runtime that disagrees with that file loses.
3. **Pipeline contract.** Stage I/O is defined in `docs/product/pipeline-contract.md`. Code that violates the contract is a regression.
4. **Safety review.** Health-related copy passes the safety-copy-review skill before deploy. Each tool has a skill stub that points at the canonical.
5. **Portfolio log.** Cross-package decisions land in `docs/product/portfolio-log.md`. Every tool can append; only the project-orchestrator / portfolio-writer agents are expected to.
6. **Portfolio curation.** Meaningful product ideas, architecture decisions, UX rationale, harness patterns, and problem-solving lessons are curated into `docs/portfolio/*` using `docs/harness/portfolio-curator.md`.
7. **State updates.** The "post-task requirements" in CLAUDE.md (update `project-state.json`, resolve blockers, append portfolio log, and update portfolio curation when relevant) apply regardless of which tool ran the task.

## Adding a new agent

1. Author `.claude/agents/<role>.md` (canonical content).
2. Add a row to the routing table in `AGENTS.md` (Codex).
3. Add a row to `.gemini/agents/README.md` (Gemini).
4. If the agent has a skill, also create `.claude/skills/<name>/SKILL.md` and matching stubs in `.codex/skills/` + `.gemini/skills/`.

## Adding a new skill

1. Author `.claude/skills/<name>/SKILL.md` (canonical content with frontmatter).
2. Create `.codex/skills/<name>/SKILL.md` — either a standalone copy following the existing Codex convention OR a thin reference stub that links back to `.claude/skills/`.
3. Create `.gemini/skills/<name>/SKILL.md` — reference stub.
4. Verify the skill name appears in any entry-file lists that need to know about it (most entry files don't need this).

## Adding a new tool

1. Identify the tool's entry-file convention (e.g. `.cursorrules` for Cursor, `CONVENTIONS.md` for Aider).
2. Author the entry file with three sections at minimum:
   - "Coding principles (load first)" → reference `docs/contributor-principles.md`
   - "Project context" → reference `CLAUDE.md` (most useful single-file overview), `AGENTS.md`, `docs/product/`
   - Tool-specific notes (env vars, dev tunnels, free-tier quotas)
3. Add a `.<tool>/skills/` directory of reference stubs if the tool has a skills mechanism.
4. Add a row to "Per-tool entry points" in this file.

## What we deliberately do NOT do

- **Three independent copies of every skill.** That's the drift trap.
- **Tool-specific agent role files.** Agent identities are content, not runtime. They live once.
- **Tool-specific state files.** JSON / markdown is tool-agnostic.
- **Tool-specific portfolio logs.** One log, one history.
- **Tool-specific portfolio folders.** `docs/portfolio/` is shared across tools.

## Verification

A new contributor or a new tool should pass these checks:

- [ ] The contributor-principles.md file is reachable from every entry file in three clicks or fewer.
- [ ] At least one agent role file is reachable from every entry file.
- [ ] The "current state" of the project is the same regardless of which tool you ask: the `.claude/state/session-brief.md` + `current-phase.json` + `blockers.json` are the same files for everyone.
- [ ] Adding a new skill requires touching three places (`.claude/skills/`, `.codex/skills/`, `.gemini/skills/`) but the canonical content lives in exactly one place.
- [ ] Editing the product vision or pipeline contract from any tool produces the same effective change for every other tool's next session.

## See also

- [`docs/contributor-principles.md`](../contributor-principles.md)
- [`/CLAUDE.md`](../../CLAUDE.md), [`/AGENTS.md`](../../AGENTS.md), [`/GEMINI.md`](../../GEMINI.md)
- [`/.gemini/README.md`](../../.gemini/README.md)
- [`/docs/product/portfolio-log.md`](portfolio-log.md) — 2026-05-04 entry covers the multi-tool harness alignment
