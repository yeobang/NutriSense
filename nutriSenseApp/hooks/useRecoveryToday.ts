/**
 * useRecoveryToday — read the latest recovery summary + matched evidence
 * cards + stack insights from `/v1/recovery/today`.
 *
 * The backend computes the deterministic recovery analysis nightly (or on
 * a fresh wearable sync). This hook is read-only — it does not trigger an
 * analyzer run. Both the answer-first `RecoveryHero` and the dense
 * `RecoveryTodayCard` consume this hook.
 *
 * Return shape:
 *   data      — the full `RecoveryTodayResponse` payload (summary +
 *               evidence_cards + stack_insights). Consumers that want
 *               evidence / stack insight rendering read from here.
 *   summary   — convenience alias for `data?.summary ?? null`. Hero-style
 *               consumers that only need status + cautions use this.
 *
 * Dev / fixture mode:
 *   When `EXPO_PUBLIC_USE_HEALTH_FIXTURE=1` is set in `.env.local`, the
 *   hook returns a static synthetic payload instead of hitting the network.
 *   This unblocks home-tab UI development before the B010 native HealthKit
 *   build is ready and lets contributors demo the daily-read flow without
 *   a real Apple Watch / Garmin sync.
 *
 * Refetch behavior:
 *   `useFocusEffect` fires on initial mount AND on every subsequent focus,
 *   so navigating back from /recent-state-capture immediately refreshes
 *   the card without a manual reload.
 *
 * States the consumer renders against:
 *   isLoading: true       → render skeleton
 *   summary === null      → cold-start
 *   error: Error          → render error UI with retry button
 *   summary !== null      → render the daily-read
 */
import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import {
  fetchRecoveryToday,
  type RecoverySummary,
  type RecoveryTodayResponse,
} from '@/lib/backend-api';
import { devModeRecoveryFixture, isFixtureModeEnabled } from '@/lib/recovery-fixture';

interface UseRecoveryTodayResult {
  /** Full /v1/recovery/today response. `null` when not yet fetched, no
   *  session, or backend has no summary for the user. */
  data: RecoveryTodayResponse | null;
  /** Convenience: data?.summary — what hero-style consumers read. */
  summary: RecoverySummary | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useRecoveryToday(): UseRecoveryTodayResult {
  const { session, isLoading: authLoading } = useAuth();
  const [data, setData] = useState<RecoveryTodayResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    // Fixture mode short-circuits before any auth check — useful for demos
    // with no Supabase session at all.
    if (isFixtureModeEnabled()) {
      setData(devModeRecoveryFixture());
      setIsLoading(false);
      setError(null);
      return;
    }

    if (authLoading) return;

    if (!session) {
      setData(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const resp = await fetchRecoveryToday(session);
      setData(resp);
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }, [session, authLoading]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return {
    data,
    summary: data?.summary ?? null,
    isLoading: isLoading || authLoading,
    error,
    refetch: load,
  };
}
