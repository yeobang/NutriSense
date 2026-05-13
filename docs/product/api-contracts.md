# API contracts

<!-- Update when: a new endpoint is added, a request/response field changes, auth requirements change, or a versioning decision is made. -->

> Post 2026-05-04 pivot: existing endpoints below remain valid. The pivot adds three new endpoint families (planned, not yet implemented — tracked under B011/B012/B013) that the mobile app will use for the recovery + evidence streams:
>
> | Family | Routes (planned) | Owner |
> |---|---|---|
> | Wearable rollup ingest | `POST /v1/wearable/rollups`, `GET /v1/wearable/connection-status`, `DELETE /v1/wearable/data` | Wearable Data Agent |
> | Recovery analysis | `POST /v1/recovery/analyze`, `GET /v1/recovery/today`, `GET /v1/recovery/history?days=14` | Recovery Analysis Agent |
> | Evidence library | `GET /v1/evidence/cards?topic=...&supplement_id=...`, `GET /v1/evidence/cards/:id` | Evidence Agent |
>
> Detailed shapes for the new endpoints will be added below as each is implemented. The existing supplement-stack + AI explain routes remain canonical and unchanged.

Canonical HTTP API contracts for NUTRISENSE. These define the interface between `nutriSenseApp/` (mobile client) and `backend-api` (FastAPI service). Supabase is accessed directly by the mobile app for reads covered by RLS; `backend-api` handles writes that require multi-table coordination or private-key integrations (OCR, analysis, AI assistant, recovery, evidence retrieval).

This document defines **data shape and boundaries only**. Scoring logic, medical rules, recovery rules, and AI prompt strategy live in their respective canon files.

---

## Conventions

### Base URL

```
Development : http://localhost:8000
Production  : TBD — must be decided and documented before first mobile integration
```

All endpoints below are relative to the base URL.

### API versioning

All routes are prefixed with `/v1/`. Breaking changes (field removal, type change, behavior change) require a new version prefix (`/v2/`). Additive changes (new optional fields) do not require a new version.

The `/v1/` prefix is confirmed in place — the mobile analysis screen calls `/v1/analysis/run` and `/v1/analysis/:id` and these routes function. See portfolio log entry 2026-04-12.

### Authentication

All `backend-api` endpoints require a valid Supabase JWT in the `Authorization` header.

```
Authorization: Bearer <supabase-jwt>
```

The backend validates the JWT using Supabase's public key and extracts `sub` as the authoritative user identity. Requests without a valid JWT receive `401 Unauthorized`.

### Content type

```
Content-Type: application/json
Accept: application/json
```

### Standard error shape

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description (not shown to users verbatim)",
    "details": {}
  }
}
```

| HTTP status | When used |
|-------------|-----------|
| `400` | Request body invalid or missing required field |
| `401` | Missing or expired JWT |
| `403` | Valid JWT but user lacks permission |
| `404` | Resource not found |
| `409` | Conflict (e.g. idempotent call with mismatched state) |
| `422` | Semantically invalid input |
| `429` | Rate limit exceeded |
| `502` | Upstream provider error (Google Vision, AI model API) |
| `500` | Unexpected server error |

---

## Endpoints

---

### `POST /v1/ocr/normalize`

**Purpose**: Run OCR on a supplement label image (Korean/English/Japanese/Chinese), return structured normalized ingredient data. The mobile app must present this on a review screen before saving anything.

**Auth**: Required.

**Behavior**: Synchronous. Blocks until Vision API returns and normalization completes. Typical latency: 1–4 seconds.

**Side effects**: Writes `raw_text`, `normalized_result`, `overall_confidence` to the `ocr_sessions` row immediately after normalization. These fields are immutable.

#### Request

```json
POST /v1/ocr/normalize
Authorization: Bearer <jwt>

{
  "image_url": "https://<project>.supabase.co/storage/v1/object/sign/label-images/<path>?token=...",
  "ocr_session_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "lang": "ko"
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `image_url` | string (URL) | Yes | Signed Supabase Storage URL. |
| `ocr_session_id` | string (UUID) | Yes | Must reference an existing `ocr_sessions.id` belonging to the authenticated user. |
| `lang` | string | No | Display language for canonical names: `"en"` \| `"ko"` \| `"ja"` \| `"zh"`. Request body wins; otherwise backend falls back to `profiles.preferred_language`, then `"en"`. Unknown values are ignored and fall back. |

#### Response `200 OK`

```json
{
  "ocr_session_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "overall_confidence": 0.912,
  "confidence_level": "high",
  "needs_review": false,
  "detected_language": "ko",
  "ingredients": [
    {
      "original_text": "비타민 C 500 mg",
      "name": "Vitamin C",
      "catalog_id": "00000000-0002-0000-0000-000000000000",
      "quantity": 500.0,
      "unit": "mg",
      "match_confidence": 0.98,
      "needs_review": false
    },
    {
      "original_text": "알 수 없는 성분 X",
      "name": "Unmatched ingredient X",
      "catalog_id": null,
      "quantity": null,
      "unit": null,
      "match_confidence": 0.0,
      "needs_review": true
    }
  ]
}
```

| Field | Type | Notes |
|-------|------|-------|
| `overall_confidence` | float [0,1] | Mean Vision API symbol confidence |
| `confidence_level` | enum | `high` (≥0.85) \| `medium` (0.70–0.84) \| `low` (<0.70) |
| `needs_review` | boolean | `true` if `confidence_level == low` OR any ingredient has `needs_review == true` |
| `detected_language` | string | Best-guess language detected in label text |
| `ingredients[].original_text` | string | Verbatim OCR line before normalization |
| `ingredients[].name` | string | Canonical catalog display name localized to `lang` when matched; otherwise the raw OCR ingredient text |
| `ingredients[].catalog_id` | string (UUID) \| null | Matched `supplements_catalog.id`; `null` if unmatched |
| `ingredients[].quantity` | float \| null | Numeric quantity after unit normalization |
| `ingredients[].unit` | string \| null | Canonical unit (`mg \| mcg \| IU \| g`); `null` if unknown |
| `ingredients[].match_confidence` | float [0,1] | Alias lookup confidence |
| `ingredients[].needs_review` | boolean | `true` when unmatched or low confidence |

#### Error states

| Status | Code | Condition |
|--------|------|-----------|
| `400` | `INVALID_REQUEST` | Missing field or malformed UUID |
| `401` | `UNAUTHORIZED` | |
| `403` | `FORBIDDEN` | `ocr_session_id` belongs to another user |
| `404` | `SESSION_NOT_FOUND` | `ocr_session_id` does not exist |
| `409` | `SESSION_ALREADY_REVIEWED` | Session already terminal |
| `422` | `IMAGE_URL_EXPIRED` | Signed URL has expired |
| `502` | `OCR_PROVIDER_ERROR` | Google Cloud Vision API error |
| `500` | `INTERNAL_ERROR` | |

---

### `POST /v1/supplements/log`

**Purpose**: Save a user-confirmed supplement with its individual nutrient entries to Supabase. Coordinates the multi-table write (`supplement_logs` + `nutrient_entries`) using service_role, then marks the `ocr_session` as `reviewed`.

**Auth**: Required.

**Idempotency**: Idempotent when `idempotency_key` is provided. Scoped to the authenticated user.

#### Request

```json
POST /v1/supplements/log
Authorization: Bearer <jwt>

{
  "idempotency_key": "a7f3e891-0001-4b2c-9c1d-000000000001",
  "ocr_session_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "name": "브랜드X 멀티비타민",
  "frequency": "daily",
  "brand": "Brand X",
  "sku": "BX-MULTI-001",
  "batch_number": "LOT-2026-05",
  "time_of_day": "08:30",
  "with_food": true,
  "every_other_day": false,
  "notes": "식사와 함께",
  "source": "ocr",
  "nutrient_entries": [
    {
      "catalog_id": "00000000-0002-0000-0000-000000000000",
      "name": "Vitamin C",
      "quantity": 500.0,
      "unit": "mg",
      "match_confidence": 0.98,
      "source_text": "비타민 C 500 mg"
    }
  ]
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `idempotency_key` | string (UUID) | Recommended | Client-generated UUID; prevents duplicate saves on retry |
| `ocr_session_id` | string (UUID) \| null | No | If provided, session transitions to `reviewed` |
| `name` | string | Yes | User-confirmed product name |
| `frequency` | string | No | `daily \| twice_daily \| weekly \| as_needed` |
| `brand` | string | No | User-entered brand/manufacturer label |
| `sku` | string | No | Optional product SKU or store identifier |
| `batch_number` | string | No | Optional product lot/batch number |
| `time_of_day` | string | No | Intended intake time, `HH:MM` or `HH:MM:SS` |
| `with_food` | boolean | No | Intended intake instruction |
| `every_other_day` | boolean | No | True when intended schedule is every other day |
| `notes` | string | No | Free text |
| `source` | enum | Yes | `ocr \| manual` |
| `nutrient_entries` | array | Yes | At least one entry required |
| `nutrient_entries[].catalog_id` | string (UUID) \| null | No | Matched `supplements_catalog.id`; `null` if unmatched |
| `nutrient_entries[].name` | string | Yes | User-confirmed ingredient name |
| `nutrient_entries[].quantity` | float | Yes | Confirmed numeric quantity |
| `nutrient_entries[].unit` | string | Yes | `mg \| mcg \| IU \| g` |
| `nutrient_entries[].match_confidence` | float [0,1] | No | Original pipeline confidence |
| `nutrient_entries[].source_text` | string | No | Original OCR line text (immutable audit) |

#### Response `201 Created`

```json
{
  "supplement_log_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "nutrient_entry_ids": ["a1b2c3d4-...", "e5f6g7h8-..."],
  "ocr_session_status": "reviewed",
  "limitations": []
}
```

---

### `GET /v1/supplements/catalog`

**Purpose**: Return the canonical supplement catalog for search and manual entry. The catalog is multilingual — each entry includes aliases in supported languages.

**Auth**: Required.

**Behavior**: Synchronous. Cacheable.

#### Request

```
GET /v1/supplements/catalog?q=비타민&language=ko
Authorization: Bearer <jwt>
```

| Param | Type | Notes |
|-------|------|-------|
| `q` | string | Search query; matches against canonical name and multilingual aliases |
| `language` | string | Preferred language for display: `ko \| en \| ja \| zh` |
| `category` | string | Filter: `vitamin \| mineral \| herb \| amino_acid \| fatty_acid \| probiotic \| other` |

#### Response `200 OK`

```json
{
  "items": [
    {
      "id": "00000000-0002-0000-0000-000000000000",
      "canonical_name": "Vitamin C",
      "display_name": "비타민 C",
      "aliases": {
        "ko": ["비타민 C", "아스코르브산", "비타민씨"],
        "en": ["Vitamin C", "ascorbic acid", "L-ascorbic acid"],
        "ja": ["ビタミンC", "アスコルビン酸"],
        "zh": ["维生素C", "抗坏血酸"]
      },
      "category": "vitamin",
      "unit": "mg",
      "reference_url": "https://ods.od.nih.gov/factsheets/VitaminC-HealthProfessional/"
    }
  ],
  "total": 1
}
```

---

### `POST /v1/analysis/run`

**Purpose**: Trigger a deterministic comparison of the user's scanned product against their current supplement stack. Returns an `analysis_run_id` that the client polls for results.

**Auth**: Required.

**Behavior**: Asynchronous. Returns immediately with `status: "pending"`. Poll `GET /v1/analysis/:id`.

#### Request

```json
POST /v1/analysis/run
Authorization: Bearer <jwt>

{
  "supplement_log_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7"
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `supplement_log_id` | string (UUID) | No | If provided, runs comparison specifically including this new product. If omitted, runs against all supplement_logs. |

#### Response `202 Accepted`

```json
{
  "analysis_run_id": "c56a4180-65aa-42ec-a945-5fd21dec0538",
  "status": "pending"
}
```

---

### `GET /v1/analysis/:id`

**Purpose**: Fetch status and results of an analysis run.

**Auth**: Required.

**Behavior**: Synchronous. Returns classification results for polling.

#### Response `200 OK` — status `completed`

```json
{
  "analysis_run_id": "c56a4180-65aa-42ec-a945-5fd21dec0538",
  "status": "completed",
  "rules_version": "1.0.0",
  "result": {
    "analysis_result_id": "d290f1ee-6c54-4b01-90e6-d701748f0851",
    "overall_status": "attention_needed",
    "summary_counts": {
      "reduce": 1,
      "keep": 2,
      "consider_adding": 1,
      "unclassified": 1
    },
    "summary_display": {
      "headline_key": "analysis.summary.attention_needed",
      "body_key": "analysis.summary.items_to_review",
      "body_params": { "count": 1 }
    },
    "caution_flags": [
      {
        "type": "DUPLICATE_NUTRIENT",
        "canonical_ingredient_id": "00000000-0003-0000-0000-000000000000",
        "name": "Vitamin D3",
        "combined_quantity": 3000.0,
        "unit": "IU",
        "threshold": 4000.0,
        "message_key": "caution.duplicate_nutrient"
      }
    ],
    "classifications": [
      {
        "nutrient_entry_id": "a1b2c3d4-...",
        "canonical_ingredient_id": "00000000-0003-0000-0000-000000000000",
        "name": "Vitamin D3",
        "quantity": 1000.0,
        "unit": "IU",
        "classification": "keep",
        "reason_code": "WITHIN_RANGE"
      }
    ]
  }
}
```

**Mobile rendering rule**: The app must render `overall_status` and `summary_display` from the API response verbatim. It must not compute an alternative summary by counting `classifications[]` itself.

---

### `POST /v1/analysis/preview`

**Purpose**: Run deterministic analysis for a scanned candidate product before saving it to the user's stack. This endpoint does not write `analysis_runs` or `analysis_results`.

**Auth**: Required.

#### Request

```json
POST /v1/analysis/preview
Authorization: Bearer <jwt>

{
  "candidate_ingredients": [
    {
      "name": "Vitamin D3",
      "quantity": 1000.0,
      "unit": "IU"
    }
  ]
}
```

#### Response `200 OK`

Returns the same inline analysis shape as a completed analysis result, plus `candidate_nutrient_ids` to identify which `classifications[]` entries belong to the candidate product. Response also includes `interaction_warnings` and `cost_insights`.

---

### `POST /v1/reports/{analysis_run_id}` / `GET /v1/reports/{analysis_run_id}`

**Purpose**: Create or fetch an immutable consultation report snapshot derived from a completed analysis run.

**Auth**: Required.

- `POST` is idempotent: if a report already exists for the analysis run, it returns the existing report id.
- `GET` returns `report_snapshot`, `life_stage_at_report`, and share metadata.

---

### `GET /v1/profile` / `PUT /v1/profile`

**Purpose**: Read or update the authenticated user's profile context used by analysis and AI explanation.

**Auth**: Required.

Tracked fields include `date_of_birth`, `gender`, `life_stage`, `goals`, `timezone`, `preferred_language`, `pregnancy_status`, `conditions`, `medications`, and `allergies`.

---

### `POST /v1/ai/explain`

**Purpose**: Request an AI-assisted explanation of the analysis result, given user context. The AI assistant explains what the extracted product contains, why any flags matter, and what practical next steps to consider.

**Auth**: Required.

**Behavior**: Synchronous (streaming optional in future). Typical latency: 2–6 seconds depending on AI model.

**Important**: The AI response is informational only. The mobile app must append a disclaimer: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."

#### Request

```json
POST /v1/ai/explain
Authorization: Bearer <jwt>

{
  "analysis_run_id": "c56a4180-65aa-42ec-a945-5fd21dec0538",
  "recent_state": {
    "fatigue": true,
    "poor_sleep": false,
    "stress": true,
    "stomach_discomfort": false,
    "custom_note": "요즘 두통이 자주 있어요"
  },
  "user_question": "이 비타민 D3를 지금 먹어도 되나요?"
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `analysis_run_id` | string (UUID) | Yes | Must belong to the authenticated user; must be `completed` |
| `recent_state` | object | No | Optional context about the user's current state |
| `recent_state.fatigue` | boolean | No | |
| `recent_state.poor_sleep` | boolean | No | |
| `recent_state.stress` | boolean | No | |
| `recent_state.stomach_discomfort` | boolean | No | |
| `recent_state.custom_note` | string | No | Max 200 characters; free text |
| `user_question` | string | No | Max 500 characters; specific question |

#### Response `200 OK`

```json
{
  "explanation_id": "f7a2c1b0-...",
  "analysis_run_id": "c56a4180-65aa-42ec-a945-5fd21dec0538",
  "response": {
    "summary": "이 제품에는 비타민 D3 1,000 IU가 포함되어 있습니다. 현재 스택과 합산하면 하루 3,000 IU로, 상한 섭취량(4,000 IU)에 아직 여유가 있습니다.",
    "caution_notes": [
      "비타민 D는 지용성이므로 과다 섭취 시 체내에 축적될 수 있습니다. 장기 복용 시 전문가와 상담하세요."
    ],
    "suggested_actions": [
      "현재 용량은 적절합니다. 계속 복용해도 무방합니다.",
      "피로감이 있으신 경우, 비타민 B12 수치도 함께 확인해 보세요."
    ],
    "disclaimer": "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요.",
    "model_version": "gemini-2.5-flash"
  }
}
```

| Field | Type | Notes |
|-------|------|-------|
| `explanation_id` | string (UUID) | Stored for audit |
| `response.summary` | string | 2–4 sentence plain-language summary of what the label contains and its stack impact |
| `response.caution_notes` | array of string | Specific cautions relevant to the user's profile and flags |
| `response.suggested_actions` | array of string | Practical, non-prescriptive next steps |
| `response.disclaimer` | string | Always present. Mobile app must render this. |
| `response.model_version` | string | AI model used; stored for audit |

#### Error states

| Status | Code | Condition |
|--------|------|-----------|
| `400` | `INVALID_REQUEST` | |
| `401` | `UNAUTHORIZED` | |
| `403` | `FORBIDDEN` | `analysis_run_id` belongs to another user |
| `404` | `NOT_FOUND` | `analysis_run_id` does not exist |
| `422` | `ANALYSIS_NOT_COMPLETE` | `analysis_run` status is not `completed` |
| `502` | `AI_PROVIDER_ERROR` | Upstream AI model API error |
| `500` | `INTERNAL_ERROR` | |

---

## Versioning strategy

| Scenario | Action |
|----------|--------|
| Add optional response field | No version bump |
| Add optional request field | No version bump |
| Remove or rename a field | New version prefix (`/v2/`) + support old for one release cycle |
| Change a field's type | New version prefix required |
| Change behavior (different result for same input) | New version prefix + changelog in `portfolio-log.md` |

---

## Assumptions

1. **Supabase direct access for catalog reads**: The mobile app may query `supplements_catalog` and `ingredient_aliases` directly via the Supabase client SDK for autocomplete and search.
2. **Multi-ingredient supplements must go through `backend-api`**: The mobile app must use `POST /v1/supplements/log` for multi-ingredient products so that `nutrient_entries` rows are written in one transaction.
3. **JWT expiry is handled by the mobile app**: The app refreshes the JWT before it expires; backend does not implement refresh logic.
4. **AI responses are stored for audit**: `POST /v1/ai/explain` responses are persisted server-side for auditability and safety review.
5. **Rate limiting**: `POST /v1/ocr/normalize` and `POST /v1/ai/explain` call paid external APIs. A per-user rate limit must be implemented before production launch. Target: 20 OCR calls/day, 50 AI calls/day (TBD).

---

## Open questions

- [ ] **Production base URL**: must be decided and documented before first mobile integration.
- [x] **`/v1/` prefix on scaffold**: confirmed resolved — mobile client calls `/v1/` paths and integration is live (portfolio log 2026-04-12).
- [ ] **AI model provider**: which LLM for `POST /v1/ai/explain`? Must be decided before AI route is implemented.
- [ ] **Streaming AI responses**: `POST /v1/ai/explain` is currently synchronous. Streaming (SSE or chunked JSON) may be needed if latency is > 4 seconds.
- [ ] **Rate limiting implementation**: per-user rate limit for OCR and AI routes before production.
- [ ] **`POST /v1/analysis/run` delivery**: polling defined. Supabase Realtime push is an alternative.
- [x] **`reason_code` vocabulary**: decided — MVP codes defined in `engine-rules.md`.
- [x] **OCR audit field ownership**: decided — `backend-api` writes `raw_text`, `normalized_result`, `overall_confidence`.
- [x] **AI explanation layer**: decided — route within `backend-api`, not a separate service.

## References

- Domain entities: `docs/product/domain-model.md`
- Engine rules: `docs/product/engine-rules.md`
- Architecture: `docs/product/system-architecture.md`
