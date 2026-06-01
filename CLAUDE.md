# Claude — NUTRISENSE repository context

This file orients Claude Code to how work is organized in this monorepo. Keep it concise; detailed rules live in `docs/product/` and `.claude/skills/*/SKILL.md`.

## Coding principles (load first)

Read [`docs/contributor-principles.md`](docs/contributor-principles.md) before any non-trivial work. Four short rules:
1. **Think before coding** — surface assumptions and tradeoffs; ask if unclear.
2. **Simplicity first** — minimum code; no speculative abstractions.
3. **Surgical changes** — every changed line must trace to the user's request.
4. **Goal-driven execution** — define a verification checkpoint for each step.

These complement (do not replace) the working agreements below.

## Multi-tool harness

This repo is also developed from OpenAI Codex CLI and Gemini CLI. State / agents / skills / portfolio log are shared. See [`docs/product/harness-multi-tool.md`](docs/product/harness-multi-tool.md) for the full model. Claude-specific assets:

- **Agents**: canonical at [`.claude/agents/`](.claude/agents/). These are also the source of truth for Codex / Gemini routing.
- **Skills**: canonical at [`.claude/skills/`](.claude/skills/). Codex / Gemini stubs reference these.
- **State**: [`.claude/state/`](.claude/state/) — shared by every tool.

## Repository layout

```
nutriSenseApp/          ← PRIMARY product surface (Expo / React Native)
v0-nutrisense-ui-design/← Design reference ONLY — not the production implementation
backend-api/            ← FastAPI: OCR pipeline, ingredient normalization, comparison engine, AI assistant layer
supabase/               ← Schema, migrations, RLS policies, seeds
docs/product/           ← Product canon: vision, architecture, UX, engine rules, release criteria
docs/harness/           ← Shared harness playbooks, including Portfolio Curator
docs/portfolio/         ← Korean portfolio source material: journal, idea bank, technology map, case-study outline
.claude/agents/         ← Agent role definitions
.claude/skills/         ← Claude skill playbooks
.codex/skills/          ← Codex skill playbooks
```

## Repository reality checks

- `backend-api/` and `supabase/` already exist as active scaffolds with migrations, tests, and real routes. Treat them as real package roots.
- `v0-nutrisense-ui-design/` may contain web-only code, local auth helpers, and deployment settings. It is **reference-only** — not the production implementation.
- This workspace may not have a single root git repo yet. Do not assume root-level git commands work; inspect package boundaries first.

## Key boundaries — read before changing anything

| Concern | Where it lives | Notes |
|---------|---------------|-------|
| Mobile screens and navigation | `nutriSenseApp/app/` | Expo Router file-based routing; mobile is the primary product surface |
| UI components and theming | `nutriSenseApp/components/`, `constants/` | Reuse before adding new abstractions |
| Auth, row access, persistence | `/supabase` | Source of truth for user data |
| Pipeline stage contracts | `docs/product/pipeline-contract.md` | I/O for all 5 stages; absolute rules; single authority |
| OCR text extraction (Stage 1) | `/backend-api` + `.claude/agents/ocr-agent.md` | Vision API call only; no parsing |
| Label parsing (Stage 2) | `/backend-api` + `.claude/agents/parsing-agent.md` | Structure detection, de-noise; no name mapping |
| Ingredient normalization (Stage 3) | `/backend-api` + `.claude/agents/normalization-agent.md` | Alias lookup, unit conversion; 4-language |
| Deterministic comparison and rules (Stage 4) | `/backend-api` | Never embed overlap/caution logic in the mobile app |
| AI assistant layer (Stage 5) | `/backend-api` | Contextual, safety-oriented, non-diagnostic; never overrides Stage 4 |
| Analysis model architecture | `docs/product/analysis-model.md` | Four models (Cardio Efficiency / Recovery Risk / Routine Impact / Stack Safety), ML-readiness schema, data quality rules, RAG position — read before designing any new analysis feature |
| Cardio Efficiency Model | `docs/product/cardio-efficiency-model.md` | HEI 수식, Adaptation Velocity/Acceleration, 기준 세션 정의, 적응 사이클 탐지, 자연 실험 설계, workout_sessions 스키마 — 훈련 분석 기능 구현 전 필수 참조 |
| Design patterns | `v0-nutrisense-ui-design/` | Reference for visual intent — do NOT treat as production code |

## Working agreements

1. **Small, reviewable changes.** Match existing patterns for imports, naming, and file layout.
2. **Schema or API changes**: run `.claude/skills/supabase-schema-guard/SKILL.md` first; keep TypeScript types in sync.
3. **UI work**: follow `.claude/skills/expo-ui-polish/SKILL.md`; prioritize the photo-capture → OCR review → AI result flow.
4. **Pipeline work**: the OCR → Parsing → Normalization → Analysis → AI pipeline is defined in `docs/product/pipeline-contract.md`. Each stage has a single responsibility and explicit I/O. Use `.claude/skills/ocr-normalization/SKILL.md`, `.claude/skills/parser-contract/SKILL.md`, `.claude/skills/normalization-mapping/SKILL.md`. Never skip stages. Never embed analysis in the mobile app.
5. **Health copy**: any user-visible string about supplements, medicines, dosing, or outcomes must pass `.claude/skills/safety-copy-review/SKILL.md`. This applies to both supplement and medicine label content. Prefer "참고용입니다" framing over prescriptive language.
6. **Before implementing**: run `.claude/skills/spec-hardening/SKILL.md` on any new spec to catch gaps before writing code.
7. **Cross-package work**: log the decision in `docs/product/portfolio-log.md` via **Portfolio ops** agent.
8. **Portfolio curator**: when meaningful product ideas, architecture decisions, harness patterns, UX rationale, problem-solving lessons, or portfolio-worthy implementations appear, follow `docs/harness/portfolio-curator.md` and update the relevant `docs/portfolio/*` file. Portfolio notes are Korean by default and must be grounded in actual files, tests, verification commands, failures, or resolved blockers.
9. **Docs drift**: if package reality changes, update `docs/product/` in the same pass.
10. **Phase awareness**: read `.claude/state/session-brief.md` first — it gives the complete current state in one file. Then `.claude/state/current-phase.json` and `.claude/state/blockers.json` for detail. Do not start Phase N+1 work before Phase N exit gates pass.
11. **State and portfolio update after every task**: after completing any task that modifies code, adds a screen, adds an endpoint, or changes product behavior — always execute the following three steps before ending the response:
    1. Update `.claude/state/project-state.json` → set `last_completed_step` (date, owner, summary of what changed).
    2. If a blocker was resolved, move it from `open_blockers` to `resolved_blockers` in `.claude/state/blockers.json`.
    3. Append a dated entry to `docs/product/portfolio-log.md` following the `### YYYY-MM-DD — Title` format (Decision, Rationale, Owner, Links). Cross-package or backend+mobile work always warrants an entry. Pure UI-only tweaks within the same screen may be batched into one entry per session.
    4. If the work has reusable portfolio value, update `docs/portfolio/*` using `docs/harness/portfolio-curator.md`.
    Do NOT skip this step even for "small" changes. If uncertain whether something is worth logging, log it.

## Agents

Role definitions and routing: `AGENTS.md`. Full agent prompts: `.claude/agents/`.

## Skills

Reusable playbooks: `.claude/skills/<name>/SKILL.md` (Claude Code) and `.codex/skills/<name>/SKILL.md` (Codex). Load the relevant skill when the task matches.

---

# Product Definition: NUTRISENSE

**Tagline:** 같은 운동에서 심박 반응이 어떻게 변하는지 추적하고, 수면·생활습관·영양제 스택이 훈련 적응에 미치는 영향을 분석하는 전문 컨디션 분석 앱.

NUTRISENSE is a **professional training adaptation analysis platform** for runners, cyclists, triathletes, and active users — from serious athletes to beginner runners who want to understand how their body adapts to training. The core question is not "how do I feel today?" but **"why is my training efficiency changing, and what is driving that change?"**

**Primary value**: track whether the same workout is becoming easier over time (HR efficiency trend), detect when adaptation is stalling or reversing, and surface which variables — sleep, alcohol, supplements, training load — correlate with those changes. Specific numbers and evidence, never prescription.

**Active-user calibration**: Analysis is tuned for people whose normal week includes meaningful training load. A single HRV dip or RHR elevation is not a signal to rest — it is context for understanding where in the adaptation cycle the user is. The primary lens is the Fitness-Fatigue model: Fitness (chronic load, 6-week) − Fatigue (acute load, 7-day) = Form (today's readiness). Recovery messaging always acknowledges training state before interpreting biometrics.

**Power comes from specificity, not from prescription**: Every observation is grounded in exact numbers — HR efficiency delta vs 4-week baseline, adaptation velocity in bpm/week, the specific variable that changed when adaptation stalled, the evidence card that grounds the suggestion. Conservative framing + specific data is more trustworthy than vague coaching language.

This product is:
- A **training adaptation tracker**: Pace:HR efficiency trend, adaptation velocity and acceleration, Zone 2 progression, HR drift, Heart Rate Recovery — built on the exercise physiology Fitness-Fatigue / supercompensation model
- A **life-variable analyzer**: sleep, alcohol, caffeine, training load, supplement stack — tracked as inputs that may influence adaptation rate, with variable-attribution analysis
- A **supplement-stack manager**: overlap / excess / deficiency / caution analysis with per-source rules (KDCA / NIH / CNS / MHLW); supplements are a variable in the adaptation equation, not a separate domain
- A **wearable-data-first AI condition assistant**: HRV (rMSSD), RHR, sleep, workout data from Apple Health / HealthKit / Garmin
- An **evidence-informed assistant** grounded in a curated Evidence Library with pharmacist- and sports-scientist-reviewed cards
- A **multilingual ingredient normalizer** (KR/EN/JP/CN) as a sub-feature for fast supplement-stack input via OCR

This product is NOT:
- A diagnosis or treatment tool
- A medical device or replacement for clinicians
- A supplement shopping marketplace or subscription
- A generic wellness super-app or calorie/fitness tracker
- A "label translation app" — multilingual OCR is an input convenience, not the identity
- An automatic "latest-paper" recommender — research enters only through the curated Evidence Library

---

## Core User Flow

```
Connect Apple Health / Apple Watch (sleep, HR, resting HR, HRV, workouts)
  → Build / edit supplement stack (manual entry OR OCR from a label photo)
  → (Optional) capture recent state (fatigue, poor sleep, stress, soreness, low appetite)
  → Open today's read:
      Wearable Recovery Analysis (deterministic baseline comparison)
    + Supplement Stack Analysis  (deterministic overlap/excess/caution)
    + Evidence Library retrieval (curated, reviewed cards)
    + Profile + conditions + medications + recent state
        → AI Condition Assistant assembles the context
        → Conservative, evidence-grounded summary + practical next steps
        → Professional consultation flag when appropriate
```

OCR is invoked from the supplement-stack input path — not as the front door of the product. Multilingual OCR remains useful for imported / travel / foreign products and stays as a sub-feature behind the manual-entry path.

---

## Primary Output Model

Every "today's read" surface answers these in order:

1. **How does my body look today?** — recovery summary vs personal baseline (sleep, resting HR, HRV, training load), softened with uncertainty language.
2. **What might explain it?** — possible contributing factors from the deterministic recovery analyzer, framed as candidates not causes.
3. **Does my supplement stack overlap or stand out?** — overlap / excess / deficiency hints from the stack analyzer.
4. **Should I be cautious?** — caution flags rooted in interactions, conditions, medications, pregnancy, and Evidence Library entries.
5. **What can I check next?** — practical, conservative actions (sleep, hydration, caffeine/alcohol, training intensity, stack review, professional consultation).

Raw classification codes (`reduce` / `keep` / `consider_adding`) and raw biometric numbers are inputs to questions 1–4 — they are never surfaced verbatim as the answer.

---

## Analysis Priority

When today's read is computed, the deterministic engine prioritizes:

1. Recovery burden signals against the user's own baseline (HRV decrease, resting HR elevation, sleep deficit, training-load increase) **and** their interaction with subjective state.
2. Supplement-stack duplicate / overlap across the active stack.
3. Excess risk (quantity above the regulator's UL for the user's age × sex × life-stage × pregnancy).
4. Caution flags driven by conditions, medications, pregnancy, and Evidence Library trigger conditions.
5. Ingredient identification failures (low confidence / unmatched) routed to the OCR review screen.
6. Intake timing suggestions (secondary).
7. Cost optimization (future, not first-open scope).

---

## AI Condition Assistant Role

The AI assistant is **not a generic chatbot, not a diagnostic engine, and not the analyzer**. It is a contextual decision-support layer that **explains** the deterministic outputs and curated evidence in plain language.

Context it receives:
- User profile (age, sex, exercise type, exercise frequency, conditions, medications, allergies, pregnancy status, preferred reference source)
- Wearable recovery snapshot (sleep, HR, resting HR, HRV, recent workouts, training-load proxy, optional respiration; with baseline comparison)
- Recent state the user reported (fatigue, poor sleep, stress, soreness, low appetite)
- Current supplement stack and per-stack analysis (overlap / excess / deficiency / caution)
- Evidence Library cards retrieved for the active topics (e.g. low HRV, training-load increase, magnesium-and-sleep)
- Pharmacist-/expert-reviewed safety copy templates
- User's question (optional)

The AI must:
- Explain today's recovery picture against the user's baseline, with explicit uncertainty
- Surface possible contributing factors as candidates, not causes
- Walk through stack overlap / excess / caution in plain language
- Suggest conservative, practical next steps (sleep, hydration, caffeine/alcohol, training adjustment, stack review, professional consultation)
- Quote / paraphrase Evidence Library claims at their stated evidence level — never invent stronger framing
- Always include the disclaimer

The AI must NOT:
- Diagnose, treat, or prescribe
- Tell the user to start, change, or stop a medication
- Claim a single supplement will improve any biometric
- Override the deterministic recovery or stack analyzer
- Cite a paper that hasn't entered the curated Evidence Library

---

## Data Strategy

We do NOT assume a complete prebuilt product database at launch, and we do NOT assume a complete supplement-recovery research base at launch.

The system starts with:
- Apple HealthKit integration (sleep, HR, resting HR, HRV, workouts, optional respiration)
- User-edited supplement stacks (manual entry as primary, OCR as fast input)
- A curated Evidence Library populated by topic (recovery metric × supplement / lifestyle factor)
- Pharmacist / expert review queue for safety copy and evidence cards
- Per-source intake/upper-limit rules (KDCA / NIH / CNS / MHLW), defaulting to KDCA for KR users

The data grows from:
- User corrections on OCR results (alias seeding)
- New Evidence Library cards entering through the review workflow
- Wearable-data baselines maturing as the user accumulates history

We do NOT:
- Copy competitor product / supplement databases
- Scrape third-party supplement catalogs
- Auto-promote raw papers into user-facing claims (only curated cards, only after review)
- Persist raw biometric streams beyond what's needed for baseline computation and audit

---

## UX Rules

1. **Mobile-first.** Native iOS for HealthKit; Android wearable-source story is secondary.
2. **Wearable-first.** The fastest path to value is the daily recovery read; supplement input is the second action.
3. **Understand first, optimize second.** Explain today's body picture before suggesting changes.
4. **Low cognitive load.** No dense dashboards; one daily read screen, drill-down on demand.
5. **Conservative by default.** Uncertainty-aware language; "may", "consider", "review with"; never "this means".
6. **Trustworthy, not clinical-heavy.** Safe and clear, not intimidating; avoid medicalized visual styling.
7. **Korean UX tone.** "~할 수 있습니다" framing over prescriptive claims.
8. **Medical-safe wording.** No absolute claims; "참고용입니다" disclaimer required on every AI surface.
9. **Recent state matters.** Subjective state from the user is a peer signal alongside HealthKit data.
10. **OCR is a tool, not the identity.** OCR review screen still surfaces Edit / Retake / Pick-from-suggestions, but it's reached from the stack input path — not the home tab.

---

## Release Quality

First-open quality bar:

- Apple HealthKit permission flow handled cleanly (granted / partial / denied paths all have a real screen)
- Polished layouts on the daily read, recovery detail, supplement stack, and stack item screens
- Loading / empty / error / "not enough data yet" states on every screen
- Animation consistency
- Korean UX tone
- Medical-safe copy across **all** AI-generated surfaces and recovery surfaces
- OCR review screen surfaces Edit / Retake / Pick-from-suggestions
- Evidence Library cards never appear without their evidence_level and review status
- AI output never appears without the disclaimer block
