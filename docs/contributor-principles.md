# Contributor coding principles

Adapted from [forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills) — four short rules that target common LLM coding failure modes (silent assumptions, over-engineering, scope creep, vague success criteria).

This file is the single source of truth. Tool-specific entry points (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) reference this document so the same principles bind every agent runtime in this repo.

These principles **complement** the project-specific working agreements in `CLAUDE.md` (architecture boundaries, pipeline stages, safety copy). They do not replace them.

---

## 1. Think before coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity first

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Sanity check: would a senior engineer call this overcomplicated? If yes, simplify.

## 3. Surgical changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it — don't delete it.

When your changes create orphans:
- Remove imports / variables / functions that **your** changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: every changed line should trace directly to the user's request.

## 4. Goal-driven execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan and verification checkpoints. Don't mark a step done until its checkpoint passes.

---

## How to use

- **As an agent runtime**: load this file at session start (your tool-specific entry point should reference it).
- **As a human contributor**: skim before opening a non-trivial PR.
- **As a reviewer**: if a PR violates one of these, point at the principle by number.

If you find yourself wanting to update these principles, update them here — the entry-point files all reference this single file.
