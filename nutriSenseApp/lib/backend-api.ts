import type { Session } from '@supabase/supabase-js';

// trim() defensively — a leading/trailing space in .env.local would otherwise
// produce fetch URLs like " https://...path" that fail with "Load failed".
const backendApiUrl = process.env.EXPO_PUBLIC_BACKEND_API_URL?.trim().replace(/\/$/, '');

interface BackendErrorShape {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

export interface AnalysisRunCreateResponse {
  analysis_run_id: string;
  status: 'pending';
}

export interface AnalysisClassificationItem {
  nutrient_entry_id: string;
  catalog_id: string | null;
  name: string;
  quantity: number | null;
  unit: string;
  classification: 'reduce' | 'keep' | 'consider_adding' | 'unclassified';
  reason_code:
    | 'WITHIN_RANGE'
    | 'ABOVE_UPPER_LIMIT'
    | 'BELOW_REFERENCE_INTAKE'
    | 'DUPLICATE_NUTRIENT'
    | 'UNMATCHED_CATALOG'
    | 'MISSING_QUANTITY';
}

export interface OCRNormalizedIngredient {
  original_text: string;
  name: string;
  quantity: number | null;
  unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
  catalog_id: string | null;
  match_confidence: number;
  needs_review: boolean;
}

export interface OCRNormalizeResponse {
  ocr_session_id: string;
  overall_confidence: number;
  confidence_level: 'high' | 'medium' | 'low';
  ingredients: OCRNormalizedIngredient[];
  raw_text: string;
  needs_review: boolean;
  product_type?: 'supplement' | 'medicine' | 'food' | 'unknown' | null;
  product_type_confidence?: number | null;
  classification_source?: string | null;
}

export interface NutrientEntryInput {
  name: string;
  quantity: number | null;
  unit: 'mg' | 'mcg' | 'IU' | 'g';
  catalog_id?: string | null;
  match_confidence?: number | null;
  source_text?: string | null;
}

export interface SupplementLogRequest {
  idempotency_key?: string | null;
  ocr_session_id?: string | null;
  name: string;
  frequency?: 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | null;
  brand?: string | null;
  sku?: string | null;
  batch_number?: string | null;
  time_of_day?: string | null;
  with_food?: boolean | null;
  every_other_day?: boolean;
  notes?: string | null;
  source: 'ocr' | 'manual';
  nutrient_entries: NutrientEntryInput[];
}

export interface SupplementLogResponse {
  supplement_log_id: string;
  nutrient_entry_ids: string[];
  ocr_session_status: string | null;
  limitations: string[];
}

export interface AnalysisSummaryCounts {
  reduce: number;
  keep: number;
  consider_adding: number;
  unclassified: number;
}

export interface AnalysisSummaryDisplay {
  headline_key: string;
  body_key: string;
  body_params: Record<string, number | string>;
}

export interface AnalysisResult {
  analysis_result_id: string;
  overall_status: 'on_track' | 'attention_needed' | 'incomplete';
  summary_counts: AnalysisSummaryCounts;
  summary_display: AnalysisSummaryDisplay;
  classifications: AnalysisClassificationItem[];
  interaction_warnings?: Array<{
    warning_key: string;
    severity: 'high' | 'caution';
    nutrient_a: string;
    nutrient_b: string | null;
  }>;
}

export interface AnalysisRunDetail {
  analysis_run_id: string;
  status: 'pending' | 'completed' | 'failed';
  created_at: string;
  completed_at: string | null;
  rules_version: string | null;
  result: AnalysisResult | null;
  error_message: string | null;
}

export interface CostInsight {
  insight_key: string;
  insight_params?: Record<string, string | number> | null;
  affected_nutrients: string[];
}

export interface AnalysisPreviewResponse {
  overall_status: 'on_track' | 'attention_needed' | 'incomplete';
  summary_counts: AnalysisSummaryCounts;
  summary_display: AnalysisSummaryDisplay;
  classifications: AnalysisClassificationItem[];
  candidate_nutrient_ids: string[];
  interaction_warnings: Array<{
    warning_key: string;
    severity: 'high' | 'caution' | 'info';
    nutrient_a: string;
    nutrient_b: string | null;
  }>;
  cost_insights: CostInsight[];
}

export interface PreviewAnalysisRequest {
  candidate_ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
  }>;
}

function requireBackendApiUrl(): string {
  if (!backendApiUrl) {
    throw new Error(
      '[NutriSense] Missing EXPO_PUBLIC_BACKEND_API_URL. Add it to nutriSenseApp/.env.local.'
    );
  }
  return backendApiUrl;
}

async function backendFetch<T>(
  path: string,
  session: Session | null,
  init?: RequestInit
): Promise<T> {
  const apiUrl = requireBackendApiUrl();

  if (!session?.access_token) {
    throw new Error('로그인이 필요합니다.');
  }

  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  const data = text ? (JSON.parse(text) as T | BackendErrorShape) : null;

  if (!response.ok) {
    const errorBody = data as BackendErrorShape | null;
    throw new Error(
      errorBody?.error?.message ||
        `Backend request failed with status ${response.status}`
    );
  }

  return data as T;
}

export function startAnalysisRun(session: Session | null) {
  return backendFetch<AnalysisRunCreateResponse>('/v1/analysis/run', session, {
    method: 'POST',
  });
}

export function getAnalysisRun(runId: string, session: Session | null) {
  return backendFetch<AnalysisRunDetail>(`/v1/analysis/${runId}`, session, {
    method: 'GET',
  });
}

export function normalizeOcrSession(
  body: { image_url: string; ocr_session_id: string; lang?: 'en' | 'ko' | 'ja' | 'zh' },
  session: Session | null
) {
  return backendFetch<OCRNormalizeResponse>('/v1/ocr/normalize', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function createSupplementLog(
  body: SupplementLogRequest,
  session: Session | null
) {
  return backendFetch<SupplementLogResponse>('/v1/supplements/log', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function deleteSupplementLog(
  logId: string,
  session: Session | null,
): Promise<void> {
  await backendFetch<null>(`/v1/supplements/log/${logId}`, session, {
    method: 'DELETE',
  });
}

export function previewAnalysis(
  body: PreviewAnalysisRequest,
  session: Session | null
) {
  return backendFetch<AnalysisPreviewResponse>('/v1/analysis/preview', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export interface RecentStateInput {
  fatigue?: boolean;
  poor_sleep?: boolean;
  stress?: boolean;
  stomach_discomfort?: boolean;
  custom_note?: string | null;
}

export interface AIExplainPreviewRequest {
  product_name?: string | null;
  candidate_ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
  }>;
  recent_state?: RecentStateInput | null;
  user_question?: string | null;
}

export interface AIResponseBody {
  summary: string;
  caution_notes: string[];
  suggested_actions: string[];
  disclaimer: string;
  model_version: string;
}

export interface AIExplainPreviewResponse {
  response: AIResponseBody;
}

export function previewAiExplain(
  body: AIExplainPreviewRequest,
  session: Session | null
) {
  return backendFetch<AIExplainPreviewResponse>('/v1/ai/explain-preview', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Recovery / wearable surface — combined (our richer evidence + stack +
// AI explain types ON TOP of main's wearable rollup POST surface).
// ---------------------------------------------------------------------------

export type RecoveryStatus =
  | 'strained'
  | 'balanced'
  | 'fresh'
  | 'insufficient_data';

export type UncertaintyLevel = 'low' | 'medium' | 'high';

/**
 * Subjective vs wearable alignment. The engine emits the first three; the
 * latter three (`aligned` / `misaligned` / `unknown`) are aliases the
 * pre-merge main branch used. Union widened so both vocabularies compile.
 */
export type SubjectiveAlignment =
  | 'consistent'
  | 'divergent'
  | 'neutral'
  | 'aligned'
  | 'misaligned'
  | 'unknown';

export interface CautionSignal {
  code: string;
  delta_pct?: number | null;
  delta_hours?: number | null;
  /** Engine emits 'caution' or 'info'. Main's tests also referenced 'high'
   *  — keep it as an accepted value so display helpers don't narrow-fail. */
  severity: 'caution' | 'info' | 'high';
  // Optional fields main's tests + dev-mock relied on. The backend doesn't
  // populate these today; left optional so future engine work can without a
  // breaking type bump.
  field?: string | null;
  observed?: number | null;
  baseline?: number | null;
}

/** Alias for callers that grew up against main's naming. Same shape. */
export type RecoveryCautionSignal = CautionSignal;

/**
 * Per-signal observed + baseline snapshot. One entry per key signal
 * (resting_hr_bpm / hrv_sdnn_ms / sleep_hours). The home tab's SignalCard
 * reads `today` and `baseline_p50` from here to render real "수면 6h 30m
 * · −42분" deltas instead of the "동기화 후 표시" empty fallback.
 *
 * Mirrors backend-api/app/schemas/recovery.py::SignalSnapshot.
 */
export interface SignalSnapshot {
  today: number | null;
  baseline_p50: number | null;
  baseline_p25: number | null;
  baseline_p75: number | null;
  recent_p50: number | null;
  n_days: number;
}

export interface RecoverySummary {
  id: string;
  user_id: string;
  as_of: string; // ISO YYYY-MM-DD
  recovery_status: RecoveryStatus;
  uncertainty_level: UncertaintyLevel;
  caution_signals: CautionSignal[];
  suggested_focus_areas: string[];
  subjective_state_alignment: SubjectiveAlignment;
  missing_data_warnings: string[];
  suggested_evidence_topics: string[];
  /** Map keyed by engine signal name. Empty for insufficient_data summaries. */
  signal_snapshots?: Record<string, SignalSnapshot>;
  rules_version: string;
  created_at: string;
}

/** Alias for callers that grew up against main's naming. Same shape. */
export type RecoverySummaryBody = RecoverySummary;

export interface EvidenceCardRef {
  id: string;
  topic: string;
  claim: string;
  evidence_level: 'low' | 'moderate' | 'high' | 'consensus_guideline';
  source_type:
    | 'peer_reviewed_paper'
    | 'meta_analysis'
    | 'clinical_guideline'
    | 'regulatory_authority'
    | 'expert_summary'
    | 'internal_curation';
  supplement_note?: string | null;
  related_metrics: string[];
  recommended_response: string[];
}

export interface StackInsight {
  topic: string;
  supplement_log_id: string;
  supplement_name: string;
  matched_nutrient_name: string;
  current_quantity?: number | null;
  current_unit?: string | null;
  evidence_card_id?: string | null;
  evidence_claim?: string | null;
}

export interface RecoveryTodayResponse {
  summary: RecoverySummary | null;
  as_of: string | null;
  evidence_cards: EvidenceCardRef[];
  stack_insights: StackInsight[];
}

export function fetchRecoveryToday(session: Session | null) {
  // Explicit method so request-spy tests (wearable-e2e) can assert it.
  return backendFetch<RecoveryTodayResponse>('/v1/recovery/today', session, {
    method: 'GET',
  });
}

/** Main's alias for fetchRecoveryToday — same call, different name. */
export const getRecoveryToday = fetchRecoveryToday;

// ---- POST /v1/wearable/rollups (mobile → backend sync) ----
// From main's wearable solidification pass. The mobile sync layer
// (lib/wearable/sync.ts) translates rich DailyRollup objects to this slim
// wire shape before POSTing.

export interface WearableRollupBackend {
  metric_date: string; // ISO YYYY-MM-DD
  sleep_hours: number | null;
  resting_hr_bpm: number | null;
  hrv_sdnn_ms: number | null;
  respiration_rate: number | null;
  workouts_summary: {
    count: number;
    total_minutes: number;
    intensity_proxy: number;
  };
  training_load_7d: number | null;
}

export interface WearableRollupsRequest {
  source: string;
  rollups: WearableRollupBackend[];
}

export interface WearableRollupsResponse {
  accepted: number;
  source: string;
}

export function postWearableRollups(
  body: WearableRollupsRequest,
  session: Session | null,
) {
  return backendFetch<WearableRollupsResponse>('/v1/wearable/rollups', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// ---- POST /v1/recovery/analyze ----

export interface RecentStateInputBody {
  fatigue?: boolean;
  poor_sleep?: boolean;
  stress?: boolean;
  soreness?: boolean;
  low_appetite?: boolean;
}

export interface RecoveryAnalyzeRequest {
  as_of?: string | null;
  recent_state?: (RecentStateInputBody & { custom_note?: string | null }) | null;
}

export interface RecoveryAnalyzeResponse {
  recovery_summary_id: string;
  summary: RecoverySummary;
}

/** Alias kept for legacy callers. */
export type RecoveryAnalyzeResponseBody = RecoveryAnalyzeResponse;

export function analyzeRecovery(
  body: RecoveryAnalyzeRequest,
  session: Session | null,
) {
  return backendFetch<RecoveryAnalyzeResponse>('/v1/recovery/analyze', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Trigger an analyzer run for today with the just-saved subjective state.
 * Used by the recent-state-capture screen so the home tab's daily-read
 * updates immediately on save instead of waiting for the nightly cron.
 * Thin wrapper around analyzeRecovery — preserves the legacy
 * (session, recentState) call signature.
 */
export function triggerRecoveryAnalyze(
  session: Session | null,
  recentState?: RecentStateInputBody,
) {
  return analyzeRecovery(
    { recent_state: recentState ?? null },
    session,
  );
}

// ---- POST /v1/ai/explain ----

export interface AICitedEvidence {
  evidence_card_id: string;
  topic: string;
  evidence_level: string;
}

export interface AIExplainResponseBody {
  explanation_id: string;
  recovery_summary_id?: string | null;
  analysis_run_id?: string | null;
  response: {
    summary: string;
    caution_notes: string[];
    suggested_actions: string[];
    disclaimer: string;
    model_version: string;
    cited_evidence_card_ids: AICitedEvidence[];
  };
}

/**
 * Ask the AI Condition Assistant to explain today's recovery summary in
 * plain Korean. Backend grounds the response in the persisted summary +
 * matching reviewed evidence cards + the user's stack. Always returns a
 * disclaimer string per the medical-safe rule.
 */
export function explainRecovery(
  session: Session | null,
  recoverySummaryId: string,
) {
  return backendFetch<AIExplainResponseBody>('/v1/ai/explain', session, {
    method: 'POST',
    body: JSON.stringify({ recovery_summary_id: recoverySummaryId }),
  });
}

/**
 * Ask the AI Condition Assistant to explain a completed analysis run in
 * plain Korean. Backend grounds the response in the stored analysis result
 * + the user's active stack. Always returns a disclaimer string.
 */
export function explainAnalysis(
  session: Session | null,
  analysisRunId: string,
) {
  return backendFetch<AIExplainResponseBody>('/v1/ai/explain', session, {
    method: 'POST',
    body: JSON.stringify({ analysis_run_id: analysisRunId }),
  });
}

// ---------------------------------------------------------------------------
// Account lifecycle (B015 — PIPA / GDPR right-to-erasure + portable export)
// ---------------------------------------------------------------------------

export interface AccountExportPayload {
  exported_at: string;
  schema_version: number;
  user_id: string;
  tables: Record<string, unknown[]>;
}

/**
 * Pull a portable JSON snapshot of every user-owned row. The response can
 * be MBs large for long-running users (7+ years of wearable data). The
 * caller saves it to FileSystem / Share / Files app on iOS so the user
 * gets an actual file, not an in-memory blob.
 */
export function exportAccount(session: Session | null) {
  return backendFetch<AccountExportPayload>('/v1/account/export', session, {
    method: 'GET',
  });
}

/**
 * Hard delete the account. The backend's Supabase admin call removes the
 * row from `auth.users`; the DB's ON DELETE CASCADE chain handles every
 * user-owned row downstream. Returns void on 204.
 *
 * After a successful call, the mobile app MUST locally sign out and clear
 * any cached profile / supplement / recovery state — the access_token in
 * `session` is now bound to a deleted user and will 401 on the next
 * request.
 */
export async function deleteAccount(session: Session | null): Promise<void> {
  await backendFetch<null>('/v1/account', session, { method: 'DELETE' });
}

// ─── Notification preferences + devices (B019) ──────────────────────────────

export interface NotificationPreferences {
  daily_intake_reminder: boolean;
  weekly_insights: boolean;
  caution_alert: boolean;
  sync_status: boolean;
  streak: boolean;
  /** ISO time string HH:MM:SS or null. */
  quiet_hours_start: string | null;
  /** ISO time string HH:MM:SS or null. */
  quiet_hours_end: string | null;
  quiet_hours_timezone: string;
}

export type NotificationPreferencesPatch = Partial<NotificationPreferences> & {
  /** Force quiet window to NULL/NULL regardless of the start/end fields. */
  clear_quiet_hours?: boolean;
};

export interface NotificationDevice {
  id: string;
  expo_push_token: string;
  platform: 'ios' | 'android' | 'web';
  device_label: string | null;
  created_at: string;
  last_seen_at: string;
}

export function getNotificationPreferences(session: Session | null) {
  return backendFetch<NotificationPreferences>('/v1/notifications/preferences', session, {
    method: 'GET',
  });
}

export function updateNotificationPreferences(
  session: Session | null,
  patch: NotificationPreferencesPatch,
) {
  return backendFetch<NotificationPreferences>('/v1/notifications/preferences', session, {
    method: 'PUT',
    body: JSON.stringify(patch),
    headers: { 'Content-Type': 'application/json' },
  });
}

export function listNotificationDevices(session: Session | null) {
  return backendFetch<{ devices: NotificationDevice[] }>(
    '/v1/notifications/devices',
    session,
    { method: 'GET' },
  );
}

export function registerNotificationDevice(
  session: Session | null,
  body: { expo_push_token: string; platform: 'ios' | 'android' | 'web'; device_label?: string | null },
) {
  return backendFetch<NotificationDevice>('/v1/notifications/devices', session, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function unregisterNotificationDevice(
  session: Session | null,
  expoPushToken: string,
): Promise<void> {
  await backendFetch<null>(
    `/v1/notifications/devices/${encodeURIComponent(expoPushToken)}`,
    session,
    { method: 'DELETE' },
  );
}

// ---------------------------------------------------------------------------
// Supplement catalog (GET /v1/supplements/catalog)
// ---------------------------------------------------------------------------

export interface CatalogItem {
  catalog_id: string;
  name: string;
  aliases: string[];
  category: string | null;
  unit: string;
  duplicate_group: string | null;
  timing_key: string | null;
  tags: string[];
  reference_url: string | null;
}

export interface CatalogListResponse {
  items: CatalogItem[];
  total: number;
}

export function getSupplementCatalog(
  session: Session | null,
  params?: { q?: string; category?: string },
) {
  const qp = new URLSearchParams();
  if (params?.q) qp.set('q', params.q);
  if (params?.category) qp.set('category', params.category);
  const qs = qp.size > 0 ? `?${qp.toString()}` : '';
  return backendFetch<CatalogListResponse>(`/v1/supplements/catalog${qs}`, session, {
    method: 'GET',
  });
}

// ---------------------------------------------------------------------------
// Backend profile (GET /PUT /v1/profile)
// Note: the mobile app currently writes profile data directly via Supabase
// client. These functions provide an alternative path through the backend,
// which applies server-side validation and writes to the audit log.
// ---------------------------------------------------------------------------

export type LifeStage = 'child' | 'teen' | 'adult' | 'pregnant' | 'postpartum' | 'senior';
export type GenderType = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type PregnancyStatus =
  | 'not_applicable'
  | 'pregnant'
  | 'breastfeeding'
  | 'prefer_not_to_say';
export type TrainingType = 'running' | 'cycling' | 'lifting' | 'mixed' | 'other' | 'sedentary';
export type TrainingIntensity = 'light' | 'moderate' | 'hard' | 'competitive';

export interface BackendProfileResponse {
  user_id: string;
  life_stage: LifeStage;
  goals: string[];
  timezone: string;
  preferred_language: 'en' | 'ko';
  date_of_birth: string | null;
  gender: GenderType | null;
  pregnancy_status: PregnancyStatus;
  conditions: string[];
  medications: string[];
  allergies: string[];
  height_cm: number | null;
  weight_kg: number | null;
  training_type: TrainingType | null;
  training_frequency_per_week: number | null;
  training_intensity_preference: TrainingIntensity | null;
  created_at: string;
  updated_at: string | null;
}

export interface BackendProfileUpdate {
  life_stage?: LifeStage | null;
  goals?: string[] | null;
  timezone?: string | null;
  preferred_language?: 'en' | 'ko' | null;
  date_of_birth?: string | null;
  gender?: GenderType | null;
  pregnancy_status?: PregnancyStatus | null;
  conditions?: string[] | null;
  medications?: string[] | null;
  allergies?: string[] | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  training_type?: TrainingType | null;
  training_frequency_per_week?: number | null;
  training_intensity_preference?: TrainingIntensity | null;
}

export function getBackendProfile(session: Session | null) {
  return backendFetch<BackendProfileResponse>('/v1/profile', session, {
    method: 'GET',
  });
}

export function updateBackendProfile(session: Session | null, body: BackendProfileUpdate) {
  return backendFetch<BackendProfileResponse>('/v1/profile', session, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Consultation reports (POST/GET /v1/reports/{analysis_run_id})
// ---------------------------------------------------------------------------

export interface CreateReportResponse {
  report_id: string;
  analysis_run_id: string;
  created_at: string;
}

export interface ConsultationReportResponse {
  report_id: string;
  analysis_run_id: string;
  life_stage_at_report: string | null;
  report_snapshot: Record<string, unknown>;
  share_token: string | null;
  share_token_expires_at: string | null;
  created_at: string;
}

export function createConsultationReport(session: Session | null, analysisRunId: string) {
  return backendFetch<CreateReportResponse>(`/v1/reports/${analysisRunId}`, session, {
    method: 'POST',
  });
}

export function getConsultationReport(session: Session | null, analysisRunId: string) {
  return backendFetch<ConsultationReportResponse>(`/v1/reports/${analysisRunId}`, session, {
    method: 'GET',
  });
}

// ---------------------------------------------------------------------------
// Consent recording (POST/GET /v1/account/consents) — GDPR/PIPA B015
// ---------------------------------------------------------------------------

export type ConsentScope =
  | 'terms_of_service'
  | 'privacy_policy'
  | 'health_data_processing'
  | 'wearable_sync'
  | 'ai_explanation'
  | 'marketing_email';

export interface ConsentRecord {
  id: string;
  user_id: string;
  scope: ConsentScope;
  version: string;
  action: 'accepted' | 'withdrawn';
  recorded_at: string;
  ip_address: string | null;
  user_agent: string | null;
}

export function recordConsent(
  session: Session | null,
  body: { scope: ConsentScope; version: string; action?: 'accepted' | 'withdrawn' },
) {
  return backendFetch<ConsentRecord>('/v1/account/consents', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function listConsents(session: Session | null) {
  return backendFetch<{ records: ConsentRecord[] }>('/v1/account/consents', session, {
    method: 'GET',
  });
}

// ---------------------------------------------------------------------------
// Profile audit log (GET /v1/account/audit/profile) — GDPR/PIPA B015
// ---------------------------------------------------------------------------

export interface ProfileAuditRecord {
  id: string;
  user_id: string;
  field: string;
  old_value: unknown | null;
  new_value: unknown | null;
  changed_at: string;
  source: string;
}

export function getProfileAudit(session: Session | null) {
  return backendFetch<{ records: ProfileAuditRecord[] }>(
    '/v1/account/audit/profile',
    session,
    { method: 'GET' },
  );
}

// ---------------------------------------------------------------------------
// Wearable connection status (GET /v1/wearable/connection-status)
// ---------------------------------------------------------------------------

export interface WearableConnectionStatus {
  connected: boolean;
  last_synced_at: string | null;
  rollup_count: number;
  earliest_date: string | null;
}

export function getWearableConnectionStatus(session: Session | null) {
  return backendFetch<WearableConnectionStatus>(
    '/v1/wearable/connection-status',
    session,
    { method: 'GET' },
  );
}

// ---------------------------------------------------------------------------
// Evidence Library (GET /v1/evidence/cards, GET /v1/evidence/cards/:id)
// ---------------------------------------------------------------------------

export function getEvidenceCards(
  session: Session | null,
  params?: { topics?: string[] },
) {
  const qp = new URLSearchParams();
  if (params?.topics?.length) qp.set('topics', params.topics.join(','));
  const qs = qp.size > 0 ? `?${qp.toString()}` : '';
  return backendFetch<{ cards: EvidenceCardRef[]; total: number }>(
    `/v1/evidence/cards${qs}`,
    session,
    { method: 'GET' },
  );
}

export function getEvidenceCard(session: Session | null, cardId: string) {
  return backendFetch<EvidenceCardRef>(
    `/v1/evidence/cards/${cardId}`,
    session,
    { method: 'GET' },
  );
}
