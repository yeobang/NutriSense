/**
 * useRecoveryToday — read the user's latest recovery summary + matched
 * evidence cards from `/v1/recovery/today`.
 *
 * The backend computes the deterministic recovery analysis nightly (or on
 * a fresh wearable sync). This hook is read-only — it does not trigger an
 * analyzer run. The home tab's "오늘의 회복" card consumes this output.
 *
 * Dev / fixture mode:
 *   When `EXPO_PUBLIC_USE_HEALTH_FIXTURE=1` is set in `.env.local`, the
 *   hook returns a static synthetic payload instead of hitting the network.
 *   This unblocks home-tab UI development before the B010 native HealthKit
 *   build is ready and lets contributors demo the daily-read flow without
 *   a real Apple Watch / Garmin sync. The fixture content lives next to
 *   the hook so the shape stays in sync with the API contract.
 *
 * States:
 *   isLoading: true  → render skeleton
 *   summary: null    → cold-start ("데이터가 더 모이면 알려드릴게요")
 *   error: Error     → render error UI with retry button
 *   summary != null  → render the daily-read card
 */
import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import {
  fetchRecoveryToday,
  type RecoveryTodayResponse,
} from '@/lib/backend-api';
import { devModeRecoveryFixture, isFixtureModeEnabled } from '@/lib/recovery-fixture';

interface UseRecoveryTodayResult {
  data: RecoveryTodayResponse | null;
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

  // useFocusEffect fires on initial mount AND on every subsequent focus,
  // so it doubles as the mount loader and the "user came back from
  // /recent-state-capture, refresh the card" trigger.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { data, isLoading, error, refetch: load };
}
