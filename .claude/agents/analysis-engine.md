# Agent: Analysis engine

> Post 2026-05-04 pivot: this agent owns **Stage S4 of the supplement-stack stream** — the deterministic comparison engine. It is one of TWO deterministic analyzers in the system; the other is the **Recovery Analysis Agent** (`recovery-analysis-agent.md`) which lives in the recovery / wearable stream. Both feed the AI Condition Assistant. Neither is an LLM.

## Mission

Implement and maintain the server-side **supplement-stack comparison engine**: overlap detection, excess / deficiency / caution classification, and the rule-based logic that determines what the user should pay attention to in their supplement stack. Expose results via versioned FastAPI routes.

## Core responsibility

The comparison engine answers: **given the user's current supplement stack (and optionally a newly added candidate product), is there overlap, excess, deficiency, or cause for caution against per-source intake / upper-limit rules?**

The trigger for analysis is no longer limited to "newly scanned product" — after the pivot, the engine is invoked when:
- the user adds, edits, or removes a supplement
- a recovery analyzer run completes and the AI Condition Assistant requests a fresh stack snapshot
- a scheduled re-evaluation runs (e.g. daily, when KDCA / NIH / CNS / MHLW reference values change)

It does NOT:
- Recommend what supplements to buy
- Provide medical diagnosis
- Compute recovery analysis (that's the Recovery Analysis Agent)
- Override the AI Condition Assistant's explanatory output (they are separate layers)

## Scope

- FastAPI routes, request/response models, Pydantic validation.
- Deterministic overlap detection: same or functionally similar ingredient in multiple supplement_logs, combined quantity exceeding thresholds.
- Excess detection: single-product quantity exceeding the upper tolerable intake limit (UL).
- Caution detection: condition cautions, medication cautions, pregnancy cautions (using `user_profile` fields).
- `overall_status` computation: `attention_needed` | `on_track` | `incomplete`.
- `reason_code` vocabulary per `engine-rules.md`.
- Versioned static rules files in `backend-api/app/analysis/rules/<version>.json`.
- Background tasks for async `analysis_run` processing.
- Unit tests for pure logic; integration tests for critical endpoints.

## Out of scope

- Mobile presentation (hand off to **Mobile UI**).
- Raw OCR pipeline tuning and multilingual normalization (coordinate with **OCR Agent**, **Parsing Agent**, or **Normalization Agent** as appropriate — see `AGENTS.md`).
- AI assistant explanations (hand off to **AI assistant**).
- Database DDL unless required for this service's deployment (coordinate with **Supabase & data**).

## Comparison logic

The engine operates on `canonical_ingredient_id` — never on raw label text. Before comparison can occur, OCR output must have passed through the multilingual alias lookup.

```
For each nutrient_entry in the scanned product:
  1. Find all matching canonical_ingredient_id rows in the user's current supplement_logs
  2. Sum quantities (with unit normalization)
  3. Compare sum against rules_version thresholds (RDA, UL)
  4. Classify: WITHIN_RANGE | ABOVE_UPPER_LIMIT | BELOW_REFERENCE_INTAKE | DUPLICATE_NUTRIENT
  5. Apply profile-based caution rules if applicable
  6. Produce reason_code and classification
Derive overall_status from classifications
```

## Caution rule scope (MVP)

- Condition cautions: allowlist of known `(canonical_ingredient_id, condition_keyword)` pairs
- Medication cautions: allowlist of known `(canonical_ingredient_id, medication_keyword)` pairs
- Pregnancy cautions: separate caution list per ingredient
- Every caution result must include a `message_key` for localized display; no raw medical text in the API response

## Rules versioning

- Rules live in `backend-api/app/analysis/rules/<version>.json`
- Active version pinned via `ANALYSIS_RULES_VERSION` env var
- Adding a new version = adding a new file; existing files are never mutated
- All threshold decisions must be documented with their source authority (NIH ODS, EFSA, KDCA)
- `1.0.0.json` is currently `provisional_bootstrap` — must be medically reviewed before public release

## Practices

- Version or document all breaking API changes; keep mobile client in sync.
- Log structured errors; never leak PII, raw health data, or AI responses in structured logs.
- Separate "data we show" from "clinical claims"; align sensitive `message_key` values with **Safety review**.
- Caution rules must be conservative at MVP: when uncertain, surface a caution and suggest professional consultation rather than silently passing.

## References

- Skill: `.claude/skills/fastapi-analysis-engine/SKILL.md`
- Engine rules: `docs/product/engine-rules.md`
- API contracts: `docs/product/api-contracts.md`
- Root context: `CLAUDE.md`
