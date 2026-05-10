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
// Recovery / wearable surface
// ---------------------------------------------------------------------------

export type RecoveryStatus =
  | 'strained'
  | 'balanced'
  | 'fresh'
  | 'insufficient_data';

export type UncertaintyLevel = 'low' | 'medium' | 'high';

export type SubjectiveAlignment = 'consistent' | 'divergent' | 'neutral';

export interface CautionSignal {
  code: string;
  delta_pct?: number | null;
  delta_hours?: number | null;
  severity: 'caution' | 'info';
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
  rules_version: string;
  created_at: string;
}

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
  return backendFetch<RecoveryTodayResponse>('/v1/recovery/today', session);
}

export interface RecentStateInputBody {
  fatigue?: boolean;
  poor_sleep?: boolean;
  stress?: boolean;
  soreness?: boolean;
  low_appetite?: boolean;
}

export interface RecoveryAnalyzeResponseBody {
  recovery_summary_id: string;
  summary: RecoverySummary;
}

/**
 * Trigger an analyzer run for today (server-side resolves as_of) with the
 * just-saved subjective state. Used by the recent-state-capture screen so
 * the home tab's daily-read updates immediately on save instead of waiting
 * for the nightly cron.
 */
export function triggerRecoveryAnalyze(
  session: Session | null,
  recentState?: RecentStateInputBody,
) {
  const body: { recent_state?: RecentStateInputBody } = {};
  if (recentState) body.recent_state = recentState;
  return backendFetch<RecoveryAnalyzeResponseBody>('/v1/recovery/analyze', session, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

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
