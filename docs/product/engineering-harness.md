# Engineering harness

<!-- Update when: a new package is added, deployment target changes, a new required environment variable is added, the CI/CD pipeline changes, a new hook is added, or a phase boundary changes. -->

Development environment, commands, environment variables, deployment, and the harness engineering model for the NUTRISENSE monorepo.

---

## Harness engineering principles

NUTRISENSE uses a **harness engineering** approach: LLM agents and human engineers operate within structured constraints, pipelines, and documentation-driven execution. The harness is the system of docs, contracts, state files, and hooks that keeps all agents aligned.

### 1. Docs = source of truth

Every product, pipeline, and architectural decision lives in `docs/product/`. Code must match the docs. When code and docs disagree, fix the docs first, then fix the code. Docs that drift from reality mislead agents and engineers equally.

Key docs an agent must read before any task:
- `CLAUDE.md` — repo layout and working agreements
- `docs/product/pipeline-contract.md` — pipeline stage I/O and absolute rules
- `docs/product/engine-rules.md` — analysis and OCR rules
- The relevant agent file (`.claude/agents/<role>.md`)

### 2. Clear module boundaries

Every component has a defined owner and scope. No component reaches into another component's internals. The boundary map lives in `docs/product/system-architecture.md`. When in doubt about ownership: check the boundaries table, not the code.

### 3. Deterministic vs AI separation

The pipeline has two distinct layers that must never be mixed:

| Layer | Examples | Rules |
|-------|---------|-------|
| Deterministic | Parsing, Normalization, Analysis | No LLM calls. Same input → same output. Must be unit-testable. |
| AI | AI Assistant Agent | Receives deterministic output as read-only. Never overrides classifications. |

The Analysis Agent must never call an LLM. The AI Assistant Agent must never recompute classifications. See `docs/product/pipeline-contract.md` Rule 1 and Rule 2.

### 4. Context-driven agents

An agent without context makes poor decisions. Every agent invocation must begin by reading:
1. Its own agent file (`.claude/agents/<role>.md`)
2. The relevant skill (`.claude/skills/<skill>/SKILL.md`)
3. The current phase (`current-phase.json`) and blockers (`blockers.json`)

Agents must not proceed on memory or assumptions from prior sessions. Each session is independent.

### 5. Replaceable components

Every pipeline stage is independently testable and replaceable. The OCR provider (currently Google Cloud Vision) can be swapped without changing the Parsing Agent. The LLM provider can be swapped without changing the Analysis Agent. Design to the interface, not the implementation.

### 6. Incremental evolution

Changes are introduced one stage at a time, with documented decisions in `docs/product/portfolio-log.md`. No stage should require simultaneous changes to multiple pipeline stages without explicit sequencing logged in the portfolio log.

### 7. Automation-first mindset

Repetitive checks belong in hooks or CI, not in human memory. Hooks enforce invariants at execution time. Phase review skills enforce gate checks at phase transitions. The goal is to make violations impossible to accidentally ship, not to rely on reviewer attention.

---

## Hooks system

Hooks are enforcement points that fire at defined moments in the agent or CI pipeline. They enforce invariants that the pipeline contract requires but that code alone cannot guarantee.

### Hook definitions

| Hook name | When it fires | What it enforces |
|-----------|--------------|-----------------|
| `pre-normalization` | Before any write to `supplement_logs` | Normalized ingredients must pass user review (OCR review screen confirmed) before any DB write |
| `pre-analysis` | Before `POST /v1/analysis/run` or `/v1/analysis/preview` | Saved stack entries should use `catalog_id` where available; candidate preview accepts normalized names and quantities before the user commits the scan |
| `pre-ai-explain` | Before `POST /v1/ai/explain` | `analysis_run` must have `status: completed`; no AI call on a pending run |
| `block-db-destructive` | Before any `DROP`, `TRUNCATE`, or schema-breaking `ALTER` | Must have explicit migration file and portfolio log entry |
| `require-tests-parsing` | Before merging any change to `backend-api/app/services/normalization.py` or `backend-api/app/services/ocr_service.py` | Golden tests must pass for all 4 languages |
| `safety-copy-check` | Before merging any change to locale files (`ko.json`, `en.json`) or AI prompt templates | `.claude/skills/safety-copy-review/SKILL.md` must pass |
| `no-infinite-loop` | In orchestrator agent cycle detection | If the same agent step has been attempted 3+ times without state change, halt and add to `blockers.json` |

### Hook implementation status

**Status**: Hooks are currently defined as documentation-level contracts enforced by agent reading and human review. Automated hook execution requires CI/CD pipeline integration (not yet configured — see CI/CD section below). When CI/CD is set up, hooks should be implemented as pre-commit or pre-merge checks.

### Adding a new hook

1. Define the hook in the table above: name, trigger moment, what it enforces.
2. Document the enforcement mechanism (CI check, pre-commit hook, agent reading requirement).
3. Add to this file and log the decision in `docs/product/portfolio-log.md`.

---

## State management

Three state files track the current execution state of the monorepo:

| File | Purpose |
|------|---------|
| `.claude/state/project-state.json` | Per-domain progress tracking (`ui`, `supabase`, `ocr`, `analysis`, `backend`, `expo`, `qa`) |
| `.claude/state/current-phase.json` | Current execution phase (0–4), status, and exit gate result |
| `.claude/state/blockers.json` | Open and resolved blockers with phase context, owner, and severity |

**Rules**:
- The orchestrator updates `project-state.json` after every completed step.
- `current-phase.json` is updated only by `project-orchestrator` or `portfolio-ops` after a phase review passes.
- `blockers.json` can be updated by any agent that discovers a blocker. Open blockers must have an `owner`.
- Never delete blocker entries — move resolved blockers to `resolved_blockers[]`.

---

## Package structure

This monorepo has three independent package roots. There is no single root-level package.json or Makefile. Run commands from within each package root.

```
nutriSenseApp/      ← Expo / React Native app (npm / bun)
backend-api/        ← FastAPI Python service (pip / uv)
supabase/           ← Supabase CLI migrations and config
```

---

## `nutriSenseApp/` — Expo app

### Prerequisites

- Node.js 20+
- Expo CLI (`npm install -g expo`)
- EAS CLI (`npm install -g eas-cli`) for build/deploy
- iOS simulator (Xcode) or Android emulator for device testing

### Commands

```bash
cd nutriSenseApp

npm install           # install dependencies
npx expo start        # start Metro bundler (dev)
npx expo start --ios  # start and open iOS simulator
npx expo start --android  # start and open Android emulator

npx tsc --noEmit      # type check
npx eslint .          # lint
npx jest              # run tests (if test suite exists)

eas build --profile preview --platform ios     # EAS preview build
eas build --profile production --platform all  # production build
```

### Environment variables (Expo)

Expo reads `.env` or `app.config.js` `extra` for runtime config. Secrets must never be committed.

| Variable | Purpose | Required |
|----------|---------|----------|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL | Yes |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key (public) | Yes |
| `EXPO_PUBLIC_BACKEND_API_URL` | `backend-api` base URL (e.g. `http://localhost:8000`) | Yes |

**Never commit**: Supabase service role key or any private API key in Expo config. The service role key lives only in `backend-api`.

---

## `backend-api/` — FastAPI service

### Prerequisites

- Python 3.11+
- `uv` (recommended) or `pip` for dependency management

### Commands

```bash
cd backend-api

uv sync                         # install dependencies (uv)
# OR
pip install -r requirements.txt # install dependencies (pip)

uvicorn app.main:app --reload   # start dev server (port 8000)

pytest                          # run all tests
pytest tests/test_routes_ocr.py # run a specific test file
pytest -v --tb=short            # verbose with short tracebacks

python -m mypy app/             # type check (if mypy configured)
```

### Environment variables (`backend-api`)

Create a `.env` file in `backend-api/` (not committed).

| Variable | Purpose | Required |
|----------|---------|----------|
| `SUPABASE_URL` | Supabase project URL | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (private — server only) | Yes |
| `SUPABASE_JWT_SECRET` | JWT secret for token validation | Yes |
| `GEMINI_API_KEY` | Gemini API key for OCR extraction and AI explanation (`gemini-2.5-flash`) | Yes |
| `GOOGLE_CLOUD_VISION_API_KEY` | Google Cloud Vision API key for OCR fallback | No in local Gemini-first flow; required only when fallback is enabled |
| `ANALYSIS_RULES_VERSION` | Active rules version (e.g. `1.0.0`) | Yes |
| `OCR_HIGH_CONFIDENCE_THRESHOLD` | Default: `0.85` | No |
| `OCR_LOW_CONFIDENCE_THRESHOLD` | Default: `0.70` | No |
| `ENV` | `development` \| `staging` \| `production` | Yes |

**Never commit** any of these values. Use `.env.example` with placeholder values for documentation.

### Route prefix

All production API routes are mounted under the `/v1/` prefix in `backend-api/app/main.py`. Route modules keep local prefixes such as `/ocr`, `/analysis`, `/ai`, `/profile`, `/reports`, and `/supplements`.

### Local mobile tunnel

For local device testing, run `backend-api/start.bat`. It starts FastAPI and a Cloudflare quick tunnel via `cloudflared tunnel --url http://localhost:8000`. Copy the printed `https://*.trycloudflare.com` URL into `nutriSenseApp/.env.local` as `EXPO_PUBLIC_BACKEND_API_URL`, then restart Metro with cache clear. The URL changes when the tunnel restarts.

---

## `supabase/` — Supabase CLI

### Prerequisites

- Supabase CLI (`brew install supabase/tap/supabase` or from official docs)
- A Supabase project (project ID and service role key)

### Commands

```bash
cd supabase

supabase start                  # start local Supabase stack (Docker required)
supabase db diff                # show pending schema changes
supabase migration new <name>   # create a new migration file
supabase db push                # push migrations to remote project
supabase gen types typescript   # generate TypeScript types from schema
```

### Supabase environment

| Variable | Purpose |
|----------|---------|
| `SUPABASE_PROJECT_ID` | Used by CLI for remote commands |
| `SUPABASE_DB_PASSWORD` | Used by CLI for direct DB access |

---

## Deployment

### `backend-api`

**Target**: TBD — must be decided and documented before first mobile integration. Candidates: Railway, Fly.io, Google Cloud Run, Docker + any PaaS.

Requirements for whatever is chosen:
- Environment variables set as secrets (not in code)
- HTTPS-only for all `/v1/` routes
- Health endpoint: `GET /health` returns `200` when the service is ready
- Structured JSON logs (not raw print statements)

### `nutriSenseApp`

- Builds managed via **Expo EAS**.
- EAS build profiles: `development`, `preview`, `production`.
- `production` profile must point all environment variables to production endpoints.
- Store submission: App Store (iOS) and Google Play (Android).

---

## CI/CD

**Status**: Not yet configured. CI/CD pipeline must be set up before the first public release.

Recommended checks for each PR:
- `backend-api`: `pytest`, type check, lint
- `nutriSenseApp`: `tsc --noEmit`, lint
- `supabase`: `supabase db diff` to verify no uncommitted schema drift

Recommended CI provider: GitHub Actions (TBD — log decision in `portfolio-log.md` when chosen).

---

## Feature flags

**Status**: No system chosen yet. Must be decided before first production rollout of analysis or AI features.

Candidates: PostHog, LaunchDarkly, Expo remote config, simple env-based flags.

Requirements:
- Per-feature on/off for gradual rollouts
- Kill switch for AI assistant if needed
- Server-side flags preferred (not bundled in the app) to enable instant changes without a new build

---

## Local development setup (full stack)

To run the full stack locally:

1. Start Supabase local stack: `cd supabase && supabase start`
2. Start `backend-api`: `cd backend-api && uvicorn app.main:app --reload`
3. Start Expo: `cd nutriSenseApp && npx expo start`
4. Set `EXPO_PUBLIC_BACKEND_API_URL=http://localhost:8000` in `nutriSenseApp/.env`
5. Set `SUPABASE_URL` and keys to the local Supabase stack values (printed by `supabase start`)

---

---

## Workflow principles

These govern how work is sequenced and executed across agents and sessions.

1. **Context quality > code quality.** A well-specified stage produces better code than a fast implementation of a vague spec. Spend time on specs and contracts before writing code.

2. **Iterate specs multiple times.** Run `.claude/skills/spec-hardening/SKILL.md` on a new spec before starting implementation. Revise the spec in response to findings. A spec that survives hardening is ready to implement.

3. **Parallel agent work is allowed within a phase.** Multiple independent agents may work in parallel within the same phase (e.g., Supabase & data migrations and OCR Agent tests can proceed simultaneously in Phase 2). However, agents must not start work belonging to a future phase.

4. **Independent sessions per phase.** Each agent session starts by reading its context fresh: agent file, current-phase.json, blockers.json, and relevant skill. Sessions do not inherit state from prior runs.

5. **Strict state tracking.** After every completed action, state files must be updated before the session ends. An action that does not update state has not been recorded and may be duplicated.

6. **Docs before code.** When code and docs conflict, update the docs first to reflect the intended state, then update the code. Never silently leave docs behind.

7. **Safety review is non-negotiable.** Any change to user-visible health copy, AI prompt templates, or caution flag messages must pass `.claude/skills/safety-copy-review/SKILL.md`. This is a pre-merge requirement, not a post-ship check.

---

## References

- Architecture: `docs/product/system-architecture.md`
- Pipeline contract: `docs/product/pipeline-contract.md`
- Execution phases: `docs/product/execution-phases.md`
- Release criteria: `docs/product/release-criteria.md`
- Portfolio log: `docs/product/portfolio-log.md`
