import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import {
  getRecoveryToday,
  type RecoverySummaryBody,
} from '@/lib/backend-api';

// ---------------------------------------------------------------------------
// useRecoveryToday — read-only hook for the latest recovery_summaries row.
//
// Calls GET /v1/recovery/today on /backend-api. The deterministic recovery
// analyzer persists a summary per (user_id, as_of) and this endpoint returns
// the most recent one or `null` if the user has not synced any wearable
// rollups yet.
//
// We deliberately do NOT trigger /v1/recovery/analyze on every open — that
// re-runs the analyzer and writes a new row. Analysis is triggered by the
// sync flow (POST rollups → analyze) once per day; today's read is a cheap
// fetch.
//
// Loading states (read these directly on the home tab):
//   isLoading: true       → show skeleton card
//   summary: null         → no rollups yet (show empty state + sync CTA)
//   error: Error          → backend / auth failure (show fallback copy)
// ---------------------------------------------------------------------------

interface UseRecoveryTodayResult {
  summary: RecoverySummaryBody | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useRecoveryToday(): UseRecoveryTodayResult {
  const { session, isLoading: authLoading } = useAuth();
  const [summary, setSummary] = useState<RecoverySummaryBody | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchSummary = useCallback(async () => {
    if (authLoading) return;

    if (!session) {
      setSummary(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await getRecoveryToday(session);
      setSummary(result.summary);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
      setSummary(null);
    } finally {
      setIsLoading(false);
    }
  }, [session, authLoading]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  return {
    summary,
    isLoading: isLoading || authLoading,
    error,
    refetch: fetchSummary,
  };
}
