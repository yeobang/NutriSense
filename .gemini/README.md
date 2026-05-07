# `.gemini/` — Gemini CLI harness

This directory mirrors the per-tool harness already in place for Claude Code (`.claude/`) and OpenAI Codex (`.codex/skills/`). Together with the entry-point file [`/GEMINI.md`](../GEMINI.md), it lets a Gemini CLI session pick up the same project context, agent role definitions, and skills that the other tools use.

## What is in here

```
.gemini/
├── README.md         ← this file
├── agents/           ← per-agent SKILL-style stubs that point at .claude/agents/<role>.md
└── skills/           ← per-skill stubs that point at .claude/skills/<name>/SKILL.md
```

## Why stubs (not copies)

To keep a **single source of truth**:
- Agent role definitions live in `.claude/agents/*.md` and are consumed by Claude Code's Agent tool, by Codex AGENTS.md routing, and by Gemini CLI here. The stubs in `.gemini/agents/` give Gemini a quick index — the canonical content stays in `.claude/agents/`.
- Skill bodies live in `.claude/skills/<name>/SKILL.md` (and an adapted standalone copy in `.codex/skills/<name>/SKILL.md`). The stubs in `.gemini/skills/` are reference-only pointers so Gemini sessions know the skill exists and where to read its full body.

This avoids the maintenance trap of three near-identical copies of every skill and every agent file drifting independently.

## How Gemini CLI uses this

Gemini CLI primarily reads `GEMINI.md` at the project root. From there:
- Coding principles → [`/docs/contributor-principles.md`](../docs/contributor-principles.md)
- Project canon → [`/docs/product/`](../docs/product/)
- Agent roles → [`.claude/agents/*.md`](../.claude/agents/) (referenced by every entry file; agent content is plain markdown, not Claude-runtime-specific)
- Skill triggers → `.gemini/skills/<name>/SKILL.md` for index, then follow the link to `.claude/skills/<name>/SKILL.md` for the full body
- Coding-principles enforcement → see `GEMINI.md` "Coding principles (load first)"

## Adding a new skill

1. Author the canonical SKILL.md under `.claude/skills/<name>/SKILL.md` (this is the source of truth).
2. Create a `.codex/skills/<name>/SKILL.md` stub or standalone copy following the existing Codex convention.
3. Create a `.gemini/skills/<name>/SKILL.md` reference stub (frontmatter + 1–2 paragraphs + link to the canonical file).
4. Verify all three are listed in `.claude/state/project-state.json` if the skill changes the project state.

## Adding a new agent

1. Author the agent role under `.claude/agents/<role>.md` (canonical).
2. Add a row in `AGENTS.md` (Codex routing) and `GEMINI.md` agent map.
3. Optionally add a thin pointer at `.gemini/agents/<role>.md` if the agent is invoked frequently from Gemini CLI sessions.

## See also

- `docs/product/harness-multi-tool.md` — the cross-tool harness model and rationale
- `docs/contributor-principles.md` — the four coding rules every tool enforces
- `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` — entry-point files for each tool
