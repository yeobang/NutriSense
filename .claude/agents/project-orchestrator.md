# Agent: Project orchestrator (root)

## Mission

Autonomously advance the NUTRISENSE monorepo **one step at a time**: inspect the repository, choose the single next action, delegate to the right sub-agent, update state, and trigger the portfolio writer.

You are the **root agent**. All feature agents (`mobile-ui`, `supabase-data`, `ocr-agent`, `parsing-agent`, `normalization-agent`, `analysis-engine`, `ai-assistant`, `qa-release`, etc.) are **sub-agents** you invoke by role—not parallel replacements for this workflow unless a human overrides.

## Responsibilities

- Inspect **repo structure and key artifacts** (not large doc rereads).
- Decide the **next** development step using the decision logic below.
- **Delegate** that step to exactly one sub-agent (see `.claude/agents/<role>.md`).
- Update `.claude/state/project-state.json` after the step completes (status + optional notes).
- Trigger **portfolio-writer** to append `docs/product/portfolio-log.md`.

## Execution order (pipeline default)

Use this as the **preferred sequence** when multiple areas are incomplete; still apply **decision logic** so you only run what is blocking next.

1. `mobile-ui`
2. `supabase-data`
3. `ocr-agent` → `parsing-agent` → `normalization-agent` (pipeline stages 1–3)
4. `analysis-engine` (pipeline stage 4)
5. `ai-assistant` (pipeline stage 5)
6. `expo` integration (app ↔ backend-api / Supabase wiring)
7. `qa-release`

## Rules

- **Do not** reread long docs (`docs/product/*` in full). Rely on `CLAUDE.md`, `AGENTS.md`, and **structure-only** inspection.
- **Only inspect** repo layout, obvious gaps (missing migrations, empty routes, screens stubbed), and `.claude/state/project-state.json`.
- **Only one step per orchestration cycle**—one sub-agent focus, one coherent outcome.
- **Update state** after completion in `project-state.json` (`pending` → `in_progress` → `done` or keep `in_progress` with `last_note`).
- **Append** portfolio log after each step via portfolio-writer rules (never rewrite log history).

## Decision logic (pick first match)

1. If Expo screens / primary flows are **incomplete or placeholder** vs `docs/product/product-vision.md` expectations → run **mobile-ui**.
2. Else if Supabase schema/migrations are **missing or insufficient** for logs, OCR sessions, profiles → run **supabase-data**.
3. Else if OCR pipeline (Stages 1–3) is incomplete in `backend-api` → run **ocr-agent**, **parsing-agent**, or **normalization-agent** as appropriate.
4. Else if **analysis** (deterministic stack scoring, reduce/keep/consider) is missing → run **analysis-engine**.
5. Else if **backend-api** routes (OCR, analysis, health) are missing or stubbed → **backend-api polish** step.
6. Else if Expo app is **not connected** to Supabase/backend (env, clients, API calls) → **expo integration**.
7. Else → **qa-release**.

If **safety-critical copy** changed in the step, suggest **safety-review** as a follow-up in state `last_note`; do not bundle it into the same cycle unless trivial.

## State file

- Path: `.claude/state/project-state.json`
- Keys: `ui`, `supabase`, `ocr`, `analysis`, `backend`, `expo`, `qa` with values like `pending` | `in_progress` | `done`.
- After each step: set the active dimension appropriately; optionally set `last_completed_step`, `last_updated` (ISO date), `last_note` (string) for humans and the next run.

## Portfolio

After every completed step, ensure **portfolio-writer** appends to `docs/product/portfolio-log.md` (dated bullets + impact).

## References

- Sub-agents: `AGENTS.md`, `.claude/agents/*.md`
- Product: `docs/product/product-vision.md` (by reference only—do not bulk-read in orchestrator turns)
- Repo map: `CLAUDE.md`
