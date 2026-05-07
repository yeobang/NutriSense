# Domain model

<!-- Update when: a new entity is added, a lifecycle state changes, a field moves ownership, or schema gaps listed below are resolved. -->

> Post 2026-05-04 pivot: the existing entities below remain in place. New domains are added for wearable / recovery, evidence library, and pharmacist review. Detailed schemas for the new entities are defined in `wearable-recovery-spec.md`, `evidence-library.md`, and `pharmacist-review.md`; this document holds the ownership map and the inventory.

Canonical entity definitions for NUTRISENSE. This document is the **single source of truth** for what each entity means, who owns it, and how it moves through the system. Code, schema, and API shapes must align with these definitions.

---

## Data ownership map

**Identity & profile**

| Entity | Canonical store | Write authority | Read authority |
|--------|----------------|-----------------|----------------|
| `user_profile` | Supabase `profiles` | User (authenticated), service_role | User (own row only) |
| `recent_state_log` | Supabase `recent_state_logs` | User (authenticated) | User (own rows only) |

**Wearable & recovery (NEW post-pivot — schema migrations tracked under B011)**

| Entity | Canonical store | Write authority | Read authority |
|--------|----------------|-----------------|----------------|
| `wearable_connection` | Supabase `wearable_connections` | User (authenticated), service_role | User (own row only) |
| `wearable_daily_metric` | Supabase `wearable_daily_metrics` | service_role (mobile-computed rollups POSTed via backend) | User (own rows only) |
| `recovery_summary` | Supabase `recovery_summaries` | service_role only (recovery analyzer output) | User (own rows only) |

**Supplement stack**

| Entity | Canonical store | Write authority | Read authority |
|--------|----------------|-----------------|----------------|
| `supplement_catalog` | Supabase `supplements_catalog` | service_role only | All authenticated users |
| `ingredient_aliases` | Supabase `ingredient_aliases` | service_role only (user corrections enter review queue) | All authenticated users |
| `supplement_log` | Supabase `supplement_logs` | User (authenticated), service_role | User (own rows only) |
| `nutrient_entry` | Supabase `nutrient_entries` | service_role (on confirm) | User (own rows only) |
| `ocr_session` — mutable fields | Supabase `ocr_sessions` | User: `status` → `dismissed` only; service_role: all mutable fields | User (own rows only) |
| `ocr_session` — audit fields | Supabase `ocr_sessions` | `/backend-api` via service_role **exclusively** | User (own rows only) |
| `analysis_run` | Supabase `analysis_runs` | service_role only | User (own rows only) |
| `analysis_result` | Supabase `analysis_results` | service_role only | User (own rows only) |

**Evidence + review (NEW post-pivot — schema migrations tracked under B011)**

| Entity | Canonical store | Write authority | Read authority |
|--------|----------------|-----------------|----------------|
| `evidence_card` | Supabase `evidence_cards` | service_role only | All authenticated users (only `review_status = reviewed` rows surface in app) |
| `reviewer` | Supabase `reviewers` | service_role only | service_role |
| `expert_review_queue` | Supabase `expert_review_queue` | service_role only | service_role |
| `expert_review_audit` | Supabase `expert_review_audit` | service_role only (append-only) | service_role |

**AI**

| Entity | Canonical store | Write authority | Read authority |
|--------|----------------|-----------------|----------------|
| `ai_assistant_session` | Supabase `ai_assistant_sessions` | service_role only | User (own rows only) |
| `ai_explanation` (legacy from supplement-only era) | Supabase `ai_explanations` | service_role only | User (own rows only) |

**Write authority** means who may create or mutate a row. The Expo app never writes to entities marked service_role-only; `/backend-api` does that via the Supabase service role key.

**OCR audit field rule**: the fields `raw_text`, `normalized_result`, and `overall_confidence` on `ocr_session` are set once by `/backend-api` immediately after `POST /v1/ocr/normalize` completes. The mobile app must never send these fields in any UPDATE. Enforcement layers: (1) immutable-field trigger from migration 20260411000003 blocks any UPDATE to these columns for all roles; (2) migration 20260411000006 tightened the RLS UPDATE policy so authenticated users may only transition `status: pending → dismissed` and may not change `reviewed_at`.

---

## Entity definitions

### 1. `user_profile`

**Purpose**: Non-auth context about the user. Health conditions and medications the user has voluntarily disclosed, used as context for analysis. This is NOT a medical record.

**Owner**: Supabase `profiles` table.

**Lifecycle states**: single state (no FSM). Row is created on first sign-in; deleted on account deletion (cascades from `auth.users`).

**Relationships**:
- 1:1 with `auth.users` (Supabase Auth)
- 1:many with `supplement_log`
- 1:many with `ocr_session`
- 1:many with `analysis_run`

**Persistence strategy**: Persistent. Deleted only when the user deletes their account (`ON DELETE CASCADE` from `auth.users`).

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID; mirrors `auth.users.id` |
| `full_name` | Yes | User-provided display name |
| `date_of_birth` | Yes | Optional; used as analysis context |
| `gender` | Yes | `male \| female \| other \| prefer_not_to_say` |
| `pregnancy_status` | Yes | `not_applicable \| pregnant \| breastfeeding \| prefer_not_to_say`; used for caution detection |
| `conditions` | Yes | Free-text array; user-disclosed; NOT authoritative diagnoses |
| `medications` | Yes | Free-text array; user-disclosed; NOT authoritative prescriptions |
| `allergies` | Yes | Free-text array; user-disclosed; used for caution flagging |
| `created_at` | No | Set on insert |
| `updated_at` | No (auto) | Updated by DB trigger |

**Constraints**:
- `conditions`, `medications`, and `allergies` are informational only. The app must never present them as verified medical data.
- Do not log these fields in structured logs.
- `pregnancy_status` is used only for caution detection; it does not change reference thresholds in MVP.

---

### 2. `ingredient_aliases`

**Purpose**: Multilingual alias table mapping foreign-language ingredient names (Korean, English, Japanese, Chinese) to a canonical ingredient ID. This is the lookup table used by the OCR normalization pipeline to standardize ingredient names from any supported language.

**Owner**: Supabase `ingredient_aliases` table.

**Lifecycle states**: single state. Rows are added by service_role only; user corrections enter a review queue and are not auto-published.

**Relationships**:
- many:1 with `supplement_catalog` (via `canonical_ingredient_id`)

**Persistence strategy**: Persistent, globally shared. Grows over time from real usage and curation.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `canonical_ingredient_id` | No | FK → `supplements_catalog.id` |
| `language_code` | No | `ko \| en \| ja \| zh` |
| `alias_text` | No | The alias string in the given language (case-insensitive lookup) |
| `source` | No | `curated \| user_correction \| ocr_derived` |
| `created_at` | No | |

**Notes**:
- One canonical ingredient may have many aliases per language.
- Lookups are case-insensitive and whitespace-normalized.
- `user_correction` entries enter a separate review queue before being promoted to `curated`.
- The alias table grows from real label scans — this is the "service first, database grows" strategy.

---

### 3. `supplement_catalog`

**Purpose**: Global, service-managed reference library of known canonical supplements and ingredients. The canonical name is in English; display names and aliases in other languages live in `ingredient_aliases`.

**Owner**: Supabase `supplements_catalog` table.

**Lifecycle states**: single state. Rows are added/updated by service_role only; users never mutate the catalog.

**Relationships**:
- 1:many with `supplement_log` (via `catalog_id`)
- 1:many with `nutrient_entry` (via `catalog_id`)

**Persistence strategy**: Persistent, globally shared. No user-scoped access control on reads.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `name` | Yes (service) | Canonical display name |
| `aliases` | Yes (service) | Alternate names for fuzzy matching |
| `category` | Yes (service) | `vitamin \| mineral \| herb \| amino_acid \| fatty_acid \| probiotic \| other` |
| `unit` | Yes (service) | Canonical unit: `mg \| mcg \| IU \| g` |
| `reference_url` | Yes (service) | Link to NIH/EFSA source |
| `created_at` | No | |

---

### 3. `supplement_log`

**Purpose**: A user-confirmed record that they take a specific supplement product. Represents the product (e.g., "Brand X Multivitamin") — not an individual nutrient. Created after the user confirms an OCR scan or completes manual entry.

**Owner**: Supabase `supplement_logs` table.

**Lifecycle states**: single state. Rows are updated if the user edits (name, quantity, frequency, notes).

**Relationships**:
- many:1 with `user_profile`
- many:1 with `supplement_catalog` (optional; NULL if not matched)
- 1:many with `nutrient_entry`
- many:1 with `ocr_session` via `ocr_session_id` (NULL for manual entries)

**Persistence strategy**: Persistent. Deleted only by user action or account deletion.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `user_id` | No | FK → `profiles.id` |
| `ocr_session_id` | No | FK → `ocr_sessions.id`; NULL for manual entries. Immutable traceability link. |
| `catalog_id` | Yes | FK → `supplements_catalog.id`; NULL if no catalog match |
| `name` | Yes | User-confirmed product name; may differ from catalog |
| `quantity` | Yes | Numeric; summary-level for single-ingredient products; see schema gap note |
| `unit` | Yes | Canonical unit |
| `frequency` | Yes | `daily \| twice_daily \| weekly \| as_needed` |
| `notes` | Yes | Free text |
| `source` | No | `ocr \| manual`; set on creation, never changed |
| `created_at` | No | |
| `updated_at` | No (auto) | |

**Schema note**: `supplement_log.quantity` + `supplement_log.unit` are summary-level fields adequate for single-ingredient products only. For multi-ingredient products, the canonical quantities live in `nutrient_entry` rows. Both coexist: `supplement_log` retains its summary columns and `nutrient_entry` holds the per-ingredient detail. Deprecation of the summary columns is deferred to a future decision (see Open Questions).

---

### 4. `nutrient_entry`

**Purpose**: A single ingredient/nutrient within a supplement product. A multi-vitamin supplement_log has one nutrient_entry per ingredient (Vitamin C 500mg, Vitamin D 1000IU, etc.). This is the level at which the analysis engine operates.

**Owner**: Supabase `nutrient_entries` table (migration 20260411000003).

**Lifecycle states**: Created when a supplement_log is confirmed (via OCR or manual entry with individual nutrients). Deleted if the parent supplement_log is deleted.

**Relationships**:
- many:1 with `supplement_log`
- many:1 with `supplement_catalog` (optional match)

**Persistence strategy**: Persistent; child of supplement_log.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `supplement_log_id` | No | FK → `supplement_logs.id` |
| `catalog_id` | Yes | FK → `supplements_catalog.id`; NULL if unmatched |
| `name` | Yes | User-confirmed ingredient name |
| `quantity` | Yes | Numeric; NULL if unknown |
| `unit` | Yes | Canonical unit: `mg \| mcg \| IU \| g` |
| `match_confidence` | No | Confidence of catalog fuzzy match at time of OCR (0.0–1.0) |
| `source_text` | No | Original OCR text before normalization (immutable audit field) |
| `created_at` | No | |
| `updated_at` | No (auto) | |

**Immutability rules**:
- `source_text` and `match_confidence` are immutable — they record what the OCR pipeline saw, not what the user confirmed.
- `name`, `quantity`, `unit` are the user-confirmed values and are mutable.

---

### 5. `ocr_session`

**Purpose**: Tracks a single supplement label scan attempt from capture through user review. Transient by intent — the session is a staging area, not a permanent record. The canonical output is `supplement_log` + `nutrient_entry` rows, not the session itself.

**Owner**: Supabase `ocr_sessions` table.

**Lifecycle states**:

```
[created: pending]
    ↓ /backend-api returns normalized result
[pending] — user reviews the result
    ↓ user confirms                    ↓ user dismisses / retakes
[reviewed]                          [dismissed]
```

`reviewed` and `dismissed` are terminal states. No transition back to `pending`.

**Relationships**:
- many:1 with `user_profile`
- 1:0..1 with `supplement_log` (a confirmed session may produce one supplement_log)

**Persistence strategy**: Retained for **90 days from `reviewed_at`** (or from `created_at` if never reviewed). After this window, the row and its associated Supabase Storage object are eligible for purge. See the Retention policy section below.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `user_id` | No | FK → `profiles.id` |
| `image_storage_path` | No | Supabase Storage object path (not a URL). Set by mobile app on upload; **never** updated. |
| `raw_text` | No | Full Vision API raw text output. Set by `/backend-api` only; never by the mobile app. |
| `normalized_result` | No | JSONB of `OCRNormalizeResponse` shape. Set by `/backend-api` only. |
| `overall_confidence` | No | Mean Vision API symbol confidence (0.000–1.000). Set by `/backend-api` only. |
| `status` | Yes | `pending → reviewed \| dismissed`. Mobile app may set `dismissed`; service_role sets `reviewed`. |
| `created_at` | No | |
| `reviewed_at` | Yes | Set by service_role when `status` transitions to `reviewed` or `dismissed`. |

**Immutability rules**: `image_storage_path`, `raw_text`, `normalized_result`, and `overall_confidence` are set once and never changed. Enforcement: DB trigger added in migration 20260411000003 rejects any UPDATE to these columns regardless of the caller role. The mobile app must never attempt to write these fields; the RLS policy alone is insufficient (service_role bypasses RLS).

**Write split (explicit)**:
- Mobile app (authenticated): INSERT the row with `image_storage_path`; UPDATE `status` to `dismissed` only.
- `/backend-api` (service_role): UPDATE `raw_text`, `normalized_result`, `overall_confidence`, `status`, `reviewed_at` immediately after normalization completes.

---

### 6. `analysis_run`

**Purpose**: A request to the analysis engine to evaluate a user's current supplement intake and produce a classification (reduce / keep / consider adding) per nutrient. Persisted so that results are reproducible and auditable.

**Owner**: Supabase `analysis_runs` table (migration 20260411000004).

**Lifecycle states**:

```
[pending] — enqueued, awaiting processing by /backend-api
    ↓ engine completes
[completed]
    ↓ (if ever needed)
[failed]   — engine error; safe to retry
```

**Relationships**:
- many:1 with `user_profile`
- 1:1 with `analysis_result` (created on completion)

**Persistence strategy**: Persistent. A snapshot of input + output is retained for reproducibility. Scores must not change retroactively unless a new run is triggered.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `user_id` | No | FK → `profiles.id` |
| `input_snapshot` | No | JSONB; snapshot of `supplement_logs` + `nutrient_entries` used as input at run time |
| `rules_version` | No | Version string of the rules file loaded (e.g., `"1.0.0"`). See rules_version source below. |
| `status` | Yes | `pending \| completed \| failed` |
| `error_message` | Yes | Set on failure; NULL otherwise |
| `created_at` | No | |
| `completed_at` | Yes | Set when `status → completed` |

**`rules_version` source — decided**: The version string comes from a **static, immutable rules file** checked into source control at `backend-api/app/analysis/rules/<version>.json`. The active version is selected at startup via the `ANALYSIS_RULES_VERSION` environment variable. Adding a new rules version means adding a new file; existing files are never mutated. This guarantees that given the same file and the same `input_snapshot`, the engine always produces identical output. A DB-backed rules table would require snapshotting the entire rule set on every run, defeating reproducibility — it is not used.

**Reproducibility rule**: Given the same `input_snapshot` and `rules_version`, the engine must produce the same `analysis_result`. Results must not silently change when threshold configs are updated — a new run with a new `rules_version` must be triggered explicitly.

---

### 7. `analysis_result`

**Purpose**: The output of one `analysis_run`. Contains per-nutrient classifications (reduce / keep / consider adding) derived by the deterministic scoring engine.

**Owner**: Supabase `analysis_results` table (migration 20260411000005).

**Lifecycle states**: single state. Immutable once created.

**Relationships**:
- 1:1 with `analysis_run`
- many:1 with `user_profile` (via analysis_run)

**Persistence strategy**: Persistent and fully immutable. If scores change (due to updated rules), a new `analysis_run` is triggered; old results are kept as history.

**Fields**:

| Field | Mutable | Notes |
|-------|---------|-------|
| `id` | No | UUID |
| `analysis_run_id` | No | FK → `analysis_runs.id` (UNIQUE — one result per run) |
| `user_id` | No | FK → `profiles.id` (denormalized for fast RLS) |
| `overall_status` | No | `on_track \| attention_needed \| incomplete` — computed by engine; see engine-rules.md |
| `summary_counts` | No | JSONB: `{ "reduce": N, "keep": N, "consider_adding": N, "unclassified": N }` |
| `summary_display` | No | JSONB: copy-key object for the mobile UI; see shape below |
| `classifications` | No | JSONB array; one item per nutrient entry in scope; see shape below |
| `created_at` | No | |

**`summary_display` shape** (JSONB) — UI-safe, no raw medical text:
```json
{
  "headline_key": "analysis.summary.attention_needed",
  "body_key": "analysis.summary.items_to_review",
  "body_params": { "count": 2 }
}
```
The mobile app uses `headline_key` and `body_key` to look up localized strings from a static locale file bundled with the app. The backend never generates user-visible health text in this field.

**`classifications` item shape** (JSONB):
```json
{
  "nutrient_entry_id": "<uuid>",
  "catalog_id": "<uuid | null>",
  "name": "Vitamin D3",
  "quantity": 1000,
  "unit": "IU",
  "classification": "reduce | keep | consider_adding | unclassified",
  "reason_code": "WITHIN_RANGE"
}
```

`reason_code` is machine-readable and maps to localized display copy in the app. It is NOT a medical explanation. Valid MVP codes are defined in `docs/product/engine-rules.md`. The AI explanation layer may use `reason_code` as context when generating non-prescriptive explanatory copy.

---

## Entity relationship diagram

```
auth.users (Supabase Auth)
    │ 1:1
    ▼
user_profile
    │ 1:many
    ├──────────────┬──────────────┬──────────────┐
    ▼              ▼              ▼              ▼
supplement_log  ocr_session   analysis_run  analysis_result
    │                               │ 1:1
    │ 1:many                        └──────────────►(analysis_result)
    ▼
nutrient_entry
    │ many:1
    ▼
supplement_catalog
```

---

## Lifecycle state summary

| Entity | States | Terminal states |
|--------|--------|----------------|
| `user_profile` | (no FSM; exists or deleted) | deleted (via CASCADE) |
| `supplement_catalog` | (no FSM) | — |
| `supplement_log` | (no FSM; mutable) | deleted by user |
| `nutrient_entry` | (no FSM; mutable) | deleted with parent |
| `ocr_session` | `pending → reviewed \| dismissed` | `reviewed`, `dismissed` |
| `analysis_run` | `pending → completed \| failed` | `completed`, `failed` |
| `analysis_result` | (no FSM; immutable once created) | — |

---

## Immutable field policy

An immutable field is set once (on creation or by the first authoritative writer) and never updated. It forms the audit trail.

| Entity | Immutable fields | Set by |
|--------|-----------------|--------|
| `ocr_session` | `image_storage_path`, `raw_text`, `normalized_result`, `overall_confidence` | Mobile app sets `image_storage_path`; `/backend-api` sets the rest |
| `supplement_log` | `source`, `ocr_session_id` | Set on creation |
| `nutrient_entry` | `source_text`, `match_confidence`, `supplement_log_id` | Set on creation by service_role |
| `analysis_run` | `input_snapshot`, `rules_version`, `user_id` | Set on creation by service_role |
| `analysis_result` | All fields | Set on creation by service_role; never updated |

**Enforcement strategy**: A DB trigger (`prevent_immutable_field_update`) is added in migration 20260411000003. It raises an exception if any UPDATE targets an immutable column on `ocr_sessions` or `supplement_logs`. RLS alone is insufficient because service_role bypasses RLS — the trigger fires for all roles including service_role.

---

## Retention policy

<!-- Update when: a legal or privacy requirement changes, or a cost-based storage decision is made. -->

| Data | Retention window | Action after window |
|------|-----------------|---------------------|
| `ocr_sessions` rows | 90 days from `reviewed_at` (or `created_at` if never reviewed) | Hard delete eligible; implementation via scheduled job (TBD) |
| Supabase Storage label images (`image_storage_path`) | 90 days from the linked `ocr_session.reviewed_at` | Delete Storage object; set `image_storage_path` to `null` before row deletion, or delete the row entirely |
| `ocr_session.raw_text` | Retained with the row for the same 90-day window | Deleted with the row |
| `ocr_session.normalized_result` | Same 90-day window | Deleted with the row |
| `analysis_runs` / `analysis_results` | Indefinite (user's analysis history) | Deleted only on account deletion |
| `supplement_logs` / `nutrient_entries` | Indefinite (user's supplement history) | Deleted only by user action or account deletion |

**Rationale**: OCR sessions and raw images are staging data, not part of the user's long-term health record. Retaining them for 90 days provides a support window for disputes, then they are purged to limit storage cost and data footprint.

**Implementation TBD**: The purge mechanism (pg_cron, Supabase Edge Function, or external cron) is not yet defined. The retention window is a policy decision, not a currently enforced constraint.

---

## Migration index

All entities have corresponding migrations:

| Entity | Migration |
|--------|-----------|
| `user_profile` | `20260411000001_initial_schema.sql` |
| `supplement_catalog` | `20260411000001_initial_schema.sql` |
| `supplement_log` | `20260411000001_initial_schema.sql` |
| `ocr_session` | `20260411000001_initial_schema.sql` |
| `nutrient_entry` | `20260411000003_nutrient_entries.sql` |
| `analysis_run` | `20260411000004_analysis_runs.sql` |
| `analysis_result` | `20260411000005_analysis_results.sql` |
| Storage bucket (supplement-labels) | `20260411000008_storage_buckets.sql` |
| Idempotency keys (infrastructure) | `20260411000007_api_idempotency_keys.sql` |

---

## Open Questions

- [x] `nutrient_entry`: **decided** — separate table (migration 20260411000003). Not embedded JSONB.
- [x] `analysis_result` copy strategy: **decided** — static locale files in app bundle, keyed by `summary_display.headline_key` + `body_key`. No DB-backed localization table.
- [x] `ocr_session` retention: **decided** — 90 days from `reviewed_at`; implementation TBD.
- [x] `analysis_run.rules_version` source: **decided** — static versioned file in `backend-api/app/analysis/rules/<version>.json`; version pinned via `ANALYSIS_RULES_VERSION` env var.
- [x] `ocr_session` audit field ownership: **decided** — `/backend-api` (service_role) exclusively. DB trigger enforces immutability.
- [x] `ocr_session` RLS UPDATE tightening: **resolved** — migration 20260411000006.
- [x] `supplement_log.ocr_session_id`: **decided** — added as nullable, immutable FK for traceability.
- [x] `ingredient_aliases` table: **resolved** — migration exists and the live catalog has 1100+ ko/en/ja/zh aliases after the 2026-05-02 enrichment pass.
- [x] `ai_explanation` table: **resolved** — migration exists and `/v1/ai/explain` persists Gemini response JSON plus model metadata.
- [x] `recent_state_log` table: **resolved** — persisted per-session in Supabase and passed to the AI assistant context.
- [x] `profiles.pregnancy_status` and `profiles.allergies`: **resolved** — migration `20260421000100_profiles_pregnancy_allergies.sql` adds these columns (2026-04-21).
- [ ] `analysis_run` trigger: user-explicit action only, or also auto-triggered when `supplement_logs` change?
- [ ] `supplement_log.quantity` deprecation: once `nutrient_entries` is widely used, deprecate or keep as summary convenience?
- [ ] Soft delete: should `supplement_log` and `nutrient_entry` support soft delete for undo/history?

## References

- Schema: `supabase/migrations/`
- API shapes: `docs/product/api-contracts.md`
- Engine behavior: `docs/product/engine-rules.md`
- Architecture: `docs/product/system-architecture.md`
