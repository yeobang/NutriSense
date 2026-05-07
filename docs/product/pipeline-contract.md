# Pipeline contract

<!-- Update when: a new pipeline stage is added, an agent's I/O changes, or the enforcement rules are revised. This document is the canonical authority on what each stage does, what it consumes, and what it produces. -->

> **Direction pivot 2026-05-04.** The top-level pipeline now runs three input streams that converge in the AI Condition Assistant: (1) the recovery / wearable stream, (2) the supplement-stack stream — which contains the OCR sub-pipeline as one of its inputs, and (3) the evidence + safety stream. The OCR pipeline (Stage 1–3 below) is preserved verbatim **as a sub-feature** of the supplement-stack stream. See `wearable-recovery-spec.md`, `evidence-library.md`, and `pharmacist-review.md` for the new stream specs. This document remains canonical for stage I/O and absolute rules.

This is the **canonical pipeline contract** for NUTRISENSE. Every agent, service, and test must comply with it. When this document and any other doc conflict, this document wins.

---

## Top-level pipeline (post-pivot)

```
Recovery / wearable stream
  → [Wearable Data Agent]      normalized per-day rollups + per-user baselines + missing-signals report
  → [Recovery Analysis Agent]  recovery_status + caution_signals[] + subjective_state_alignment

Supplement-stack stream (OCR is a sub-pipeline of the input phase)
  Input phase (manual entry OR OCR sub-pipeline):
      Manual entry (mobile form)  ─┐
                                    ├─→ [Normalization Agent (S3)]  canonical_ingredient_id resolution
      Ingredient panel image       │
        → [OCR Agent (S1)]         │
        → [Parsing Agent (S2)]    ─┘
  → [Analysis Engine Agent]    classifications + caution_flags + interaction_warnings + cost_insights

Evidence / safety stream
  → [Evidence Agent]           reviewed cards retrieved by topic / supplement / user constraint
  → [Pharmacist Review Agent]  ensures every user-facing artifact carries review_status = reviewed

Convergence
  → [AI Condition Assistant]   conservative explanation that combines all three streams +
                               profile + recent_state, grounded in reviewed evidence cards,
                               returned with disclaimer
  → Output (mobile "today's read" surface or post-stack-edit explanation)
```

Each stage still has **one upstream consumer and one downstream producer** within its stream. The streams themselves run independently and only meet at the AI Condition Assistant.

This document defines the contracts for each stage. Recovery and evidence stage contracts live in `wearable-recovery-spec.md` and `evidence-library.md` respectively; the supplement-stack stream stage contracts (Stages 1–5 below) are unchanged from the pre-pivot pipeline and continue to govern the OCR sub-pipeline + analysis + AI explanation flow.

---

## Absolute rules (never break)

1. **AI must NOT perform analysis.** The AI Condition Assistant receives every analyzer's output (Recovery + Stack + Evidence retrieval) as read-only context. It explains and guides — it never recomputes, overrides, or re-classifies.
2. **Analysis must be deterministic.** Given the same input snapshot and `rules_version`, the Analysis Engine Agent and the Recovery Analysis Agent must produce identical output. No LLM calls, no randomness.
3. **Raw OCR output is not authoritative.** It must pass through Parsing and Normalization before any comparison can occur. No stage may skip ahead.
4. **Canonical ID before comparison.** The Analysis Engine Agent must never compare raw ingredient name strings. It operates only on `canonical_ingredient_id` values resolved by the Normalization Agent.
5. **Quantities must never be silently dropped.** If a quantity cannot be extracted, it must be explicitly flagged as `null` with `needs_review: true`. Do not default to zero.
6. **Human review gate after Normalization.** The mobile app must present the OCR review screen to the user before any `supplement_log` or `nutrient_entry` is written. The pipeline may not auto-commit past this gate.
7. **Evidence cards must be `reviewed`.** The AI Condition Assistant may retrieve only cards with `review_status = reviewed`. Falling back to a generic informational response is preferable to citing unreviewed cards.
8. **Per-day wearable rollups only.** The backend never receives per-minute biometric samples; the mobile app rolls up locally, the backend persists rollups + baselines.
9. **Recovery status must use `insufficient_data` when baselines are not ready.** Never fabricate a recovery score from less than 7 days of history.

---

## Stage definitions

### Stage 1 — OCR Agent

**File**: `.claude/agents/ocr-agent.md`

**Responsibility**: Extract raw text from a supplement label image. Primary extractor: Gemini 2.5 Flash (VLM, handles multilingual layouts in a single call). Fallback: Google Cloud Vision API + regex pipeline. Returns raw text and confidence metadata. Nothing more.

**Provider decision (2026-04-27, quota note updated 2026-05-02)**: Gemini 2.5 Flash is the primary OCR provider via `google-genai>=1.10.0` SDK. Vision API is retained as fallback. Model pinned to `gemini-2.5-flash` (`GEMINI_API_KEY` env var). The current key has observed free-tier quota of 20 requests/day; production needs paid quota or aggressive caching/rate limits.

**Input**:
```json
{
  "image_url": "string (signed Supabase Storage URL)",
  "lang": "en | ko | ja | zh | null"
}
```

**Output**:
```json
{
  "raw_text": "string (full extracted text output)",
  "symbol_confidence_scores": "float[] (per-symbol; used to compute overall_confidence)",
  "detected_language": "string (best-guess language)",
  "overall_confidence": "float [0,1] (mean of symbol scores)"
}
```

**Does NOT**:
- Parse structure or extract ingredient rows
- Normalize units or names
- Persist anything to the database

---

### Stage 2 — Parsing Agent

**File**: `.claude/agents/parsing-agent.md`

**Responsibility**: Transform raw OCR text into structured rows: one row per ingredient/nutrient. Handles de-noising, structure detection, and unit string extraction — but NOT unit conversion or name mapping.

**Input**:
```json
{
  "raw_text": "string",
  "detected_language": "ko | en | ja | zh"
}
```

**Output**:
```json
{
  "serving_size": "string | null",
  "rows": [
    {
      "source_line": "string (verbatim OCR line)",
      "ingredient_raw": "string (cleaned ingredient name string, original language)",
      "quantity_raw": "number | null",
      "unit_raw": "string | null (pre-normalization unit string)",
      "parse_confidence": "float [0,1]"
    }
  ]
}
```

**Does NOT**:
- Call any external API
- Map ingredient names to canonical IDs
- Apply unit conversion constants

---

### Stage 3 — Normalization Agent

**File**: `.claude/agents/normalization-agent.md`

**Responsibility**: Map parsed rows to canonical ingredient IDs and canonical units. This is the multilingual standardization layer.

**Input**: Parsing Agent output (`rows[]`)

**Output**:
```json
{
  "normalized_ingredients": [
    {
      "original_text": "string (from source_line)",
      "catalog_id": "uuid | null",
      "name": "string (localized canonical display name when matched; raw text when unmatched)",
      "quantity": "number | null",
      "unit": "mg | mcg | IU | g | null",
      "match_confidence": "float [0,1]",
      "needs_review": "boolean"
    }
  ],
  "overall_confidence": "float [0,1]",
  "confidence_level": "high | medium | low"
}
```

**Does NOT**:
- Run the comparison engine or caution rules
- Call any LLM
- Write to the database (output is returned to the mobile review screen first)

---

### Stage 4 — Analysis Agent

**File**: `.claude/agents/analysis-engine.md`

**Responsibility**: Deterministic comparison of normalized ingredients against the user's current supplement stack. Produces per-ingredient classifications and caution flags.

**Input**:
```json
{
  "normalized_ingredients": "NormalizedIngredient[] (from Normalization Agent, user-confirmed)",
  "user_profile": "{ age, sex, pregnancy_status, conditions[], medications[], allergies[] }",
  "current_stack": "SupplementLog[] with NutrientEntry[] rows",
  "rules_version": "string (e.g. '1.0.0')"
}
```

**Output**:
```json
{
  "overall_status": "on_track | attention_needed | incomplete",
  "classifications": [
    {
      "canonical_ingredient_id": "uuid",
      "classification": "reduce | keep | consider_adding | unclassified",
      "reason_code": "WITHIN_RANGE | ABOVE_UPPER_LIMIT | BELOW_REFERENCE_INTAKE | DUPLICATE_NUTRIENT | UNMATCHED_CATALOG | MISSING_QUANTITY"
    }
  ],
  "caution_flags": [
    {
      "type": "CONDITION_CAUTION | MEDICATION_CAUTION | PREGNANCY_CAUTION | DUPLICATE_NUTRIENT",
      "canonical_ingredient_id": "uuid",
      "message_key": "string (localization key; no raw medical text)"
    }
  ]
}
```

**Does NOT**:
- Call any LLM
- Produce user-visible explanatory text
- Modify any prior stage's output

---

### Stage 5 — AI Assistant Agent

**File**: `.claude/agents/ai-assistant.md`

**Responsibility**: Generate a concise, safety-oriented, plain-language explanation of the Analysis Agent's output given full user context.

**Input**:
```json
{
  "analysis_result": "Analysis Agent output (read-only — must not be altered)",
  "normalized_ingredients": "NormalizedIngredient[] (from Stage 3)",
  "user_profile": "UserProfile",
  "current_stack": "SupplementLog[]",
  "recent_state": "{ fatigue, poor_sleep, stress, stomach_discomfort, custom_note }",
  "user_question": "string | null"
}
```

**Output**:
```json
{
  "summary": "string (2–4 sentences)",
  "caution_notes": "string[] (0–3 items)",
  "suggested_actions": "string[] (1–3 items)",
  "disclaimer": "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
}
```

**Does NOT**:
- Override or contradict the Analysis Agent's classifications
- Diagnose, prescribe, or guarantee outcomes
- Perform any deterministic analysis

---

## Agent-to-service mapping (post 2026-05-04 pivot)

### Recovery / wearable stream

| Stage | Agent file | Service layer | API endpoint |
|-------|-----------|---------------|-------------|
| R1 Wearable Data | `wearable-data-agent.md` | `backend-api/app/services/wearable_service.py` *(planned, B011/B012)* | `POST /v1/wearable/rollups`, `GET /v1/wearable/connection-status` *(planned)* |
| R2 Recovery Analysis | `recovery-analysis-agent.md` | `backend-api/app/services/recovery_service.py` + `backend-api/app/recovery/engine.py` *(planned)* | `POST /v1/recovery/analyze`, `GET /v1/recovery/today`, `GET /v1/recovery/history` *(planned)* |

### Supplement-stack stream (OCR sub-pipeline preserved)

| Stage | Agent file | Service layer | API endpoint |
|-------|-----------|---------------|-------------|
| S1 OCR (sub-feature) | `ocr-agent.md` | `backend-api/app/services/ocr_service.py` + `gemini_extractor.py` | Called internally by `/v1/ocr/normalize` |
| S2 Parsing (sub-feature) | `parsing-agent.md` | Integrated in `backend-api/app/services/normalization.py` for OCR row extraction | Called internally by `/v1/ocr/normalize` |
| S3 Normalization | `normalization-agent.md` | `backend-api/app/services/normalization.py` | Called internally by `/v1/ocr/normalize` (also consumes manual entries) |
| S4 Analysis Engine | `analysis-engine.md` | `backend-api/app/analysis/engine.py` + `backend-api/app/services/analysis_service.py` | `POST /v1/analysis/run`, `POST /v1/analysis/preview`, `GET /v1/analysis/:id` |

### Evidence + safety stream

| Stage | Agent file | Service layer | API endpoint |
|-------|-----------|---------------|-------------|
| E1 Evidence | `evidence-agent.md` | `backend-api/app/services/evidence_service.py` *(planned, B013)* | `GET /v1/evidence/cards`, `GET /v1/evidence/cards/:id` *(planned)* |
| E2 Pharmacist Review | `pharmacist-review-agent.md` | `backend-api/app/services/review_service.py` *(planned)* | Internal admin tooling (not user-facing) |

### Convergence

| Stage | Agent file | Service layer | API endpoint |
|-------|-----------|---------------|-------------|
| C1 AI Condition Assistant | `ai-assistant.md` | `backend-api/app/services/ai_service.py` | `POST /v1/ai/explain`, `POST /v1/ai/explain-preview` |

> Stages marked *(planned)* are tracked under blockers B010–B014 in `.claude/state/blockers.json`. Service-layer file paths are the canonical landing spots; if the implementation lands at a different path, update this table in the same commit.

---

## Violation examples (must not happen)

| Violation | Why it breaks the contract |
|-----------|---------------------------|
| AI Condition Assistant reads raw OCR text and infers ingredients | Skips Stages S2–S4; produces unverified, non-canonical output |
| AI Condition Assistant computes recovery_status from raw HRV / sleep data | Skips R1–R2; AI is not the recovery analyzer |
| Recovery Analysis Agent calls an LLM | Mixes deterministic and non-deterministic layers; breaks reproducibility |
| Analysis Engine calls an LLM to explain a flag | Same — analysis is deterministic |
| Normalization writes to `supplement_logs` before user review | Bypasses the human review gate |
| Parsing Agent calls `ingredient_aliases` table | Couples structure detection to name mapping; breaks independent testability |
| Mobile app computes `overall_status` from `classifications[]` | Duplicates server logic; may diverge if rules change |
| Mobile app POSTs per-minute HealthKit samples to backend | Per-day rollup contract violation; backend never receives raw biometric streams |
| AI Condition Assistant cites an unreviewed Evidence card | Bypasses the pharmacist review gate |
| Backend fabricates a recovery score with <7 days of history | Insufficient-data contract violation; must return `recovery_status = insufficient_data` |

---

## Enforcement

- **Code**: Each service module in `backend-api` must map to exactly one stage. Cross-stage imports are a code smell.
- **Tests**: Each pipeline stage must have unit tests that run without calling the next stage (no integration shortcuts).
- **Hooks**: See `docs/product/engineering-harness.md` — hooks block normalization-skipping and medical-claim injection before analysis completes.
- **Safety review**: Any change to Stage 5 (AI Assistant) prompt template must pass `.claude/skills/safety-copy-review/SKILL.md` before deploy.

---

## References

- Agent files: `.claude/agents/`
- Engine rules: `docs/product/engine-rules.md`
- API contracts: `docs/product/api-contracts.md`
- Harness principles: `docs/product/engineering-harness.md`
