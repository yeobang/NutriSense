---
name: fastapi-analysis-engine
description: Build or change FastAPI analysis services—routes, models, validation, scoring logic, and tests—with stable API contracts.
---

# FastAPI analysis engine

Use this skill for work in `backend-api`: the OCR normalization pipeline, deterministic comparison engine, caution detection, and the AI assistant route. All of these serve the core NUTRISENSE flow: photo → OCR → parse → normalize → analyze → AI explanation.

## What this service does (and does not do)

**Does**: extract and standardize supplement and medicine label contents; compare against the user's current stack; detect overlap, excess, and caution conditions; provide a contextual AI explanation.

**Does not**: recommend products, suggest purchases, diagnose conditions, or provide medical certainty. This is a safety and understanding tool, not a recommendation engine.

## NUTRISENSE-specific rules

- **No business rules in the mobile app.** All comparison logic, caution detection, and classification live in `backend-api`. The mobile app renders results — it does not compute them.
- **Deterministic analysis must never call an LLM.** The comparison engine (`/v1/analysis/run`) uses static versioned rules. It produces the same output for the same input every time.
- **AI explanation must never override analysis.** The AI assistant (`/v1/ai/explain`) receives the comparison engine's output as read-only context. It explains and guides — it does not reclassify.
- **Threshold values are explicit constants.** RDA, UL, and safe limits must be defined in the versioned rules file (`backend-api/app/analysis/rules/<version>.json`) — not as magic numbers in code.
- **Medicine labels are in scope.** The OCR pipeline and analysis engine handle both supplement and medicine labels.
- **Never log raw health payloads.** Do not log `raw_text`, `normalized_result`, full profiles, or AI request/response content in structured logs. Log session IDs and confidence scores only.

## Pipeline stage alignment

This service implements Stages 1–5 of the pipeline defined in `docs/product/pipeline-contract.md`. Each stage must be implemented in its own service module:

| Stage | Module | Route |
|-------|--------|-------|
| Stage 1 — OCR | `services/ocr_service.py` (Vision API call) | `POST /v1/ocr/normalize` (internal) |
| Stage 2 — Parsing | `services/parsing_service.py` | Called by OCR route |
| Stage 3 — Normalization | `services/normalization_service.py` | Called by OCR route |
| Stage 4 — Analysis | `analysis/engine.py` | `POST /v1/analysis/run`, `GET /v1/analysis/:id` |
| Stage 5 — AI | `services/ai_service.py` | `POST /v1/ai/explain` |

No module may call a module more than one stage downstream. No module may skip a stage.

## API design

- Define Pydantic request/response models for every route. Reject ambiguous or incomplete payloads early.
- HTTP handlers stay thin. All scoring, parsing, and normalization logic lives in pure functions that tests can cover without HTTP.
- Prefer additive JSON fields for mobile clients. Never remove or rename a field without a versioned migration plan documented in `portfolio-log.md`.
- Return consistent error shapes throughout: `{ "error": { "code", "message", "details" } }`.
- All routes must use the `/v1/` prefix before any production deploy.

## Classification vocabulary

The comparison engine produces per-ingredient classifications. These are machine-readable codes mapped to localized display copy in the mobile app — they are not shown verbatim to users.

| Classification | Meaning |
|---------------|---------|
| `keep` | Within reference intake range |
| `reduce` | Exceeds upper tolerable intake, or creates dangerous overlap |
| `consider_adding` | Below recommended daily intake |
| `unclassified` | Insufficient data to classify |

Caution flags (`CONDITION_CAUTION`, `MEDICATION_CAUTION`, `PREGNANCY_CAUTION`) are additive — they do not replace the classification, they augment it.

The primary user output is **understand → compare → act**, not the classification labels themselves. The mobile app must present explanation and context before surfacing the classification labels.

## OCR normalization endpoint

- The full pipeline (`POST /v1/ocr/normalize`) runs Stages 1–3 in sequence.
- Return structured ingredients with per-item confidence scores and `needs_review` flags.
- Confidence below `OCR_LOW_CONFIDENCE_THRESHOLD` must force mobile review — never auto-promote.
- Each pipeline stage (OCR → Parsing → Normalization) must be independently unit-testable without calling the next stage.
- Support all 4 label languages: Korean (`ko`), English (`en`), Japanese (`ja`), Chinese (`zh`).

## AI assistant route

- `POST /v1/ai/explain` assembles full user context server-side: profile, current stack, comparison results, recent state.
- The LLM receives comparison engine output as read-only. It must not recompute or contradict it.
- Every response must include the required disclaimer in the `disclaimer` field.
- Store `model_version` in `ai_explanations` for audit. Do not log the full prompt.
- If the AI provider is unavailable, return `502 AI_PROVIDER_ERROR`. The mobile app falls back to showing comparison results only.

## Testing

- Unit tests for each pipeline stage in isolation (no cross-stage dependencies).
- Golden test fixtures for real-world labels in all 4 OCR languages.
- Route tests exercise the full FastAPI middleware stack (auth, validation, error shapes) without external API calls.
- Integration tests (against real Supabase) are marked with a skip flag when no test DB is available.

## Done when

Each pipeline stage is independently testable. Mobile clients can integrate without guessing field meanings. Breaking changes are logged in `portfolio-log.md` before deployment. AI responses never contain prohibited language (diagnosis, prescription, guarantees).

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Engine rules: `docs/product/engine-rules.md`
- API contracts: `docs/product/api-contracts.md`
- Agent files: `.claude/agents/analysis-engine.md`, `.claude/agents/ai-assistant.md`
