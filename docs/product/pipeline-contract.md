# Pipeline contract

<!-- Update when: a new pipeline stage is added, an agent's I/O changes, or the enforcement rules are revised. This document is the canonical authority on what each stage does, what it consumes, and what it produces. -->

This is the **canonical pipeline contract** for NUTRISENSE. Every agent, service, and test must comply with it. When this document and any other doc conflict, this document wins.

---

## The pipeline

The pipeline begins with the **ingredient panel image** — the second of two scans in the UX flow. The front-of-product scan (for product identification/catalog match) happens upstream of this pipeline in the mobile app. The pipeline contract covers only what happens after the ingredient panel image is captured.

```
Ingredient panel image (from Supabase Storage, captured by the user)
  → [OCR Agent]          raw_text + symbol_confidence
  → [Parsing Agent]      structured_rows
  → [Normalization Agent] normalized_ingredients
  → [Analysis Agent]     classifications + caution_flags
  → [AI Assistant Agent] explanation + suggested_actions
      (uses user profile + recent state from earlier in the UX flow)
  → Output (mobile result screen)
```

Each stage has **one upstream consumer and one downstream producer**. No stage may skip a step or reach back into a previous stage's raw data.

---

## Absolute rules (never break)

1. **AI must NOT perform analysis.** The AI assistant receives the Analysis Agent's output as read-only context. It explains and guides — it never recomputes, overrides, or re-classifies.
2. **Analysis must be deterministic.** Given the same `input_snapshot` and `rules_version`, the Analysis Agent must produce identical output. No LLM calls, no randomness.
3. **Raw OCR output is not authoritative.** It must pass through Parsing and Normalization before any comparison can occur. No stage may skip ahead.
4. **Canonical ID before comparison.** The Analysis Agent must never compare raw ingredient name strings. It operates only on `canonical_ingredient_id` values resolved by the Normalization Agent.
5. **Quantities must never be silently dropped.** If a quantity cannot be extracted, it must be explicitly flagged as `null` with `needs_review: true`. Do not default to zero.
6. **Human review gate after Normalization.** The mobile app must present OCR review screen to the user before any `supplement_log` or `nutrient_entry` is written. The pipeline may not auto-commit past this gate.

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

## Agent-to-service mapping

| Pipeline stage | Agent file | Service layer | API endpoint |
|---------------|-----------|---------------|-------------|
| OCR | `ocr-agent.md` | `backend-api/app/services/ocr_service.py` + `gemini_extractor.py` | Called internally by `/v1/ocr/normalize` |
| Parsing | `parsing-agent.md` | Integrated in `backend-api/app/services/normalization.py` for MVP OCR row extraction | Called internally by `/v1/ocr/normalize` |
| Normalization | `normalization-agent.md` | `backend-api/app/services/normalization.py` | Called internally by `/v1/ocr/normalize` |
| Analysis | `analysis-engine.md` | `backend-api/app/analysis/engine.py` + `backend-api/app/services/analysis_service.py` | `POST /v1/analysis/run`, `POST /v1/analysis/preview`, `GET /v1/analysis/:id` |
| AI Assistant | `ai-assistant.md` | `backend-api/app/services/ai_service.py` | `POST /v1/ai/explain`, `POST /v1/ai/explain-preview` |

---

## Violation examples (must not happen)

| Violation | Why it breaks the contract |
|-----------|---------------------------|
| AI assistant reads raw OCR text and infers ingredients | Skips Stages 2–4; produces unverified, non-canonical output |
| Analysis engine calls an LLM to explain a flag | Mixes deterministic and non-deterministic layers; breaks reproducibility |
| Normalization writes to `supplement_logs` before user review | Bypasses the human review gate |
| Parsing agent calls `ingredient_aliases` table | Couples structure detection to name mapping; breaks independent testability |
| Mobile app computes `overall_status` from `classifications[]` | Duplicates server logic; may diverge if rules change |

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
