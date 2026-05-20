import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import {
  getAnalysisRun,
  startAnalysisRun,
  type AnalysisResult,
} from '@/lib/backend-api';

export type AnalysisPhase = 'idle' | 'running' | 'done' | 'error';

export interface UseAnalysisRunResult {
  phase: AnalysisPhase;
  runId: string | null;
  result: AnalysisResult | null;
  error: string | null;
  trigger: () => Promise<void>;
  reset: () => void;
}

export function useAnalysisRun(): UseAnalysisRunResult {
  const { session } = useAuth();
  const [phase, setPhase] = useState<AnalysisPhase>('idle');
  const [runId, setRunId] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current != null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const trigger = useCallback(async () => {
    if (!session || phase === 'running') return;
    stopPolling();
    setPhase('running');
    setResult(null);
    setError(null);

    try {
      const { analysis_run_id } = await startAnalysisRun(session);
      setRunId(analysis_run_id);

      pollRef.current = setInterval(async () => {
        try {
          const detail = await getAnalysisRun(analysis_run_id, session);
          if (detail.status === 'completed') {
            stopPolling();
            setResult(detail.result);
            setPhase('done');
          } else if (detail.status === 'failed') {
            stopPolling();
            setError(detail.error_message ?? '분석 중 오류가 발생했습니다.');
            setPhase('error');
          }
          // status === 'pending' → keep polling
        } catch {
          stopPolling();
          setError('분석 상태를 확인할 수 없습니다. 잠시 후 다시 시도해주세요.');
          setPhase('error');
        }
      }, 2000);
    } catch (e) {
      setPhase('error');
      setError(e instanceof Error ? e.message : '분석을 시작할 수 없습니다.');
    }
  }, [session, phase, stopPolling]);

  const reset = useCallback(() => {
    stopPolling();
    setPhase('idle');
    setRunId(null);
    setResult(null);
    setError(null);
  }, [stopPolling]);

  // Clean up interval on unmount so it doesn't fire against a gone component.
  useEffect(() => stopPolling, [stopPolling]);

  return { phase, runId, result, error, trigger, reset };
}
