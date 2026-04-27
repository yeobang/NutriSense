# Claude — NUTRISENSE repository context

This file orients Claude Code to how work is organized in this monorepo. Keep it concise; detailed rules live in `docs/product/` and `.claude/skills/*/SKILL.md`.

## Repository layout

```
nutriSenseApp/          ← PRIMARY product surface (Expo / React Native)
v0-nutrisense-ui-design/← Design reference ONLY — not the production implementation
backend-api/            ← FastAPI: OCR pipeline, ingredient normalization, comparison engine, AI assistant layer
supabase/               ← Schema, migrations, RLS policies, seeds
docs/product/           ← Product canon: vision, architecture, UX, engine rules, release criteria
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
| Design patterns | `v0-nutrisense-ui-design/` | Reference for visual intent — do NOT treat as production code |

## Working agreements

1. **Small, reviewable changes.** Match existing patterns for imports, naming, and file layout.
2. **Schema or API changes**: run `.claude/skills/supabase-schema-guard/SKILL.md` first; keep TypeScript types in sync.
3. **UI work**: follow `.claude/skills/expo-ui-polish/SKILL.md`; prioritize the photo-capture → OCR review → AI result flow.
4. **Pipeline work**: the OCR → Parsing → Normalization → Analysis → AI pipeline is defined in `docs/product/pipeline-contract.md`. Each stage has a single responsibility and explicit I/O. Use `.claude/skills/ocr-normalization/SKILL.md`, `.claude/skills/parser-contract/SKILL.md`, `.claude/skills/normalization-mapping/SKILL.md`. Never skip stages. Never embed analysis in the mobile app.
5. **Health copy**: any user-visible string about supplements, medicines, dosing, or outcomes must pass `.claude/skills/safety-copy-review/SKILL.md`. This applies to both supplement and medicine label content. Prefer "참고용입니다" framing over prescriptive language.
6. **Before implementing**: run `.claude/skills/spec-hardening/SKILL.md` on any new spec to catch gaps before writing code.
7. **Cross-package work**: log the decision in `docs/product/portfolio-log.md` via **Portfolio ops** agent.
8. **Docs drift**: if package reality changes, update `docs/product/` in the same pass.
9. **Phase awareness**: read `.claude/state/session-brief.md` first — it gives the complete current state in one file. Then `.claude/state/current-phase.json` and `.claude/state/blockers.json` for detail. Do not start Phase N+1 work before Phase N exit gates pass.
10. **State and portfolio update after every task**: after completing any task that modifies code, adds a screen, adds an endpoint, or changes product behavior — always execute the following three steps before ending the response:
    1. Update `.claude/state/project-state.json` → set `last_completed_step` (date, owner, summary of what changed).
    2. If a blocker was resolved, move it from `open_blockers` to `resolved_blockers` in `.claude/state/blockers.json`.
    3. Append a dated entry to `docs/product/portfolio-log.md` following the `### YYYY-MM-DD — Title` format (Decision, Rationale, Owner, Links). Cross-package or backend+mobile work always warrants an entry. Pure UI-only tweaks within the same screen may be batched into one entry per session.
    Do NOT skip this step even for "small" changes. If uncertain whether something is worth logging, log it.

## Agents

Role definitions and routing: `AGENTS.md`. Full agent prompts: `.claude/agents/`.

## Skills

Reusable playbooks: `.claude/skills/<name>/SKILL.md` (Claude Code) and `.codex/skills/<name>/SKILL.md` (Codex). Load the relevant skill when the task matches.

---

# Product Definition: NUTRISENSE

**Tagline:** Know what to take. Know what to skip.

NUTRISENSE is a **mobile-first AI supplement and label assistant**. Users photograph a supplement or medicine label in any of four supported languages. The app extracts and standardizes the ingredients, compares them against the user's current supplement stack and health profile, and provides AI-assisted, safety-oriented guidance.

**The primary value is practical understanding and safety checking — not generic recommendation.**

This product is:
- A photo-first supplement and medicine label interpreter (Korean, English, Japanese, Chinese)
- A multilingual ingredient standardization tool
- A stack overlap and caution detector
- An AI assistant that explains labels and suggests practical next steps using the user's profile, conditions, medications, allergies, pregnancy status, and recent state

This product is NOT:
- A supplement shopping marketplace
- A subscription or e-commerce service
- A general wellness super-app
- A calorie or fitness tracker
- A diagnosis tool or treatment advisor
- A replacement for doctors or pharmacists
- A product claiming medical certainty

---

## Core User Flow

```
Capture recent state (optional: fatigue, poor sleep, stress, stomach discomfort)
  → Scan product front → identify / match product in catalog
  → Scan ingredient panel → OCR extracts text (Korean / English / Japanese / Chinese)
  → Editable parsed ingredient review (confirm, correct, or retake)
  → Standardize ingredients to canonical names
  → Compare against current stack → overlap / excess / caution flags
  → AI assistant: explain label, flag cautions, suggest next steps
      (uses user profile + conditions + medications + recent state)
  → Save product to stack (optional)
```

The UX has two distinct scan steps: a **front scan** to identify the product and a **ingredient panel scan** to feed the OCR pipeline. Recent state is captured before or at the start of the scan flow so the AI assistant can use it.

---

## Primary Output Model

Every result surface must answer these questions in order:

1. **What is this?** — translated/standardized label summary
2. **What matters?** — key ingredients highlighted
3. **Does it overlap?** — comparison against current stack
4. **Should I be cautious?** — excess, conflict, or caution flags
5. **What next?** — AI-suggested practical actions

The old "Reduce / Keep / Consider Adding" structure is secondary. The primary output is **understand → compare → act**.

---

## Analysis Priority

When the comparison engine runs, prioritize:

1. Duplicate / overlap detection across current stack
2. Excess risk (quantity above safe threshold)
3. Caution flags (conditions, medications, pregnancy)
4. Ingredient identification failures (low confidence / unmatched)
5. Intake timing suggestions (secondary; not required for MVP)
6. Cost optimization (future; not MVP)

---

## AI Assistant Role

The AI assistant is **not a generic chatbot**. It is a contextual decision-support assistant.

Context it receives:
- User profile (age, sex, conditions, medications, allergies, pregnancy status)
- Current supplement stack
- Extracted ingredients from the scanned product
- Overlap / excess / caution results from the rules engine
- Recent state the user reported (fatigue, poor sleep, stress, stomach discomfort)
- User's question (optional)

The AI must:
- Explain what the label contains and why it matters
- Clarify overlap or caution results in plain language
- Suggest practical next steps (review with a professional, reduce, avoid combining, timing notes)
- Be concise, empathetic, and clear about uncertainty

The AI must NOT:
- Act as a diagnostic tool
- Prescribe medications
- Claim medical certainty
- Override the deterministic comparison engine

---

## Data Strategy

We do NOT assume a complete prebuilt product database at launch.

The system starts with:
- OCR extraction from user-uploaded labels
- User review and correction
- Structured storage of confirmed products and ingredients
- Gradual internal database growth from real usage

We maintain:
- Canonical ingredient table (internal names, units)
- Multilingual aliases table (Korean, English, Japanese, Chinese names for each ingredient)
- Unit normalization table
- User-confirmed product records (curated over time)

We do NOT:
- Copy competitor product databases
- Scrape third-party supplement catalogs
- Claim full product database coverage at launch

---

## UX Rules

1. **Mobile-first.** The mobile app is the product. Web is secondary.
2. **Photo-first.** The fastest path to value is photographing a label.
3. **Understand first, optimize second.** Make the label legible before suggesting changes.
4. **Low cognitive load.** No complex dashboards at MVP. Direct flow.
5. **Trustworthy, not clinical-heavy.** Safe and clear, not intimidating.
6. **Korean UX tone.** Use "~할 수 있습니다" framing over prescriptive claims.
7. **Medical-safe wording.** No absolute claims. "참고용입니다" framing.
8. **Recent state matters.** The AI should account for fatigue, poor sleep, stress, etc.

---

## Release Quality

UI must be production-ready:

- Polished layout
- Loading, empty, and error states on every screen
- Animation consistency
- Korean UX tone
- Medical-safe copy
- OCR review screen always surfaces: Edit, Retake, and Pick-from-suggestions affordances
