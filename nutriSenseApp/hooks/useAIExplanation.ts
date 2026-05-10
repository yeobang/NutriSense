/**
 * useAIExplanation — on-demand AI explanation for a recovery_summary.
 *
 * Unlike useRecoveryToday this hook is NOT auto-loading. The home tab card
 * shows an "AI 한 줄 설명" button; tapping it calls `request()` which kicks
 * off /v1/ai/explain. State machine:
 *
 *   idle → loading → (success | error)
 *
 * Why on-demand: the AI call is paid (Groq free tier today, will be billed
 * later) and uncertain. We only run it when the user explicitly asks.
 *
 * Fixture mode (EXPO_PUBLIC_USE_HEALTH_FIXTURE=1) returns a deterministic
 * Korean response so demos and B010-blocked dev work without an LLM.
 */
import { useCallback, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import {
  explainRecovery,
  type AIExplainResponseBody,
} from '@/lib/backend-api';
import { isFixtureModeEnabled } from '@/lib/recovery-fixture';

const FIXTURE_AI_RESPONSE: AIExplainResponseBody = {
  explanation_id: 'fixture-ai-1',
  recovery_summary_id: 'fixture-recovery-summary',
  response: {
    summary:
      '오늘은 안정시 심박이 평소보다 12% 높고 HRV는 32% 낮아 회복이 부족해 보여요. ' +
      '깊은 수면도 평소보다 부족했어요. 강도 높은 훈련은 줄이고 수면·수분에 집중해 보세요.',
    caution_notes: [
      '여러 신호가 동시에 나타나는 날에는 무리한 운동을 피하는 편이 좋습니다.',
      '증상이 며칠 이상 지속되면 전문가 상담을 고려해 보세요.',
    ],
    suggested_actions: [
      '오늘 훈련 강도를 평소보다 낮춰 보세요.',
      '수분과 전해질 섭취를 점검해 보세요.',
      '취침 1시간 전 화면 노출을 줄이고 일찍 잠자리에 드세요.',
    ],
    disclaimer:
      '이 안내는 참고용입니다. 진단·처방을 대체하지 않으며, 영양제·약 변경은 전문가와 상담하세요.',
    model_version: 'fixture',
    cited_evidence_card_ids: [
      { evidence_card_id: 'card-low-hrv', topic: 'low_hrv', evidence_level: 'moderate' },
      { evidence_card_id: 'card-magnesium-sleep', topic: 'magnesium_and_sleep', evidence_level: 'moderate' },
    ],
  },
};

export type AIStatus = 'idle' | 'loading' | 'success' | 'error';

interface UseAIExplanationResult {
  status: AIStatus;
  data: AIExplainResponseBody | null;
  error: Error | null;
  request: (recoverySummaryId: string) => Promise<void>;
  reset: () => void;
}

export function useAIExplanation(): UseAIExplanationResult {
  const { session } = useAuth();
  const [status, setStatus] = useState<AIStatus>('idle');
  const [data, setData] = useState<AIExplainResponseBody | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const request = useCallback(
    async (recoverySummaryId: string) => {
      setStatus('loading');
      setError(null);
      try {
        if (isFixtureModeEnabled()) {
          // Tiny artificial delay so the loading state is visible in demos.
          await new Promise((r) => setTimeout(r, 250));
          setData(FIXTURE_AI_RESPONSE);
          setStatus('success');
          return;
        }
        const resp = await explainRecovery(session, recoverySummaryId);
        setData(resp);
        setStatus('success');
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
        setStatus('error');
      }
    },
    [session],
  );

  const reset = useCallback(() => {
    setStatus('idle');
    setData(null);
    setError(null);
  }, []);

  return { status, data, error, request, reset };
}
