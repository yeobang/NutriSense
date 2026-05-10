/**
 * useRecentStateToday — has the user logged subjective state for today?
 *
 * Why: the recovery engine's `subjective_state_alignment` only meaningfully
 * fires when the user has reported fatigue / poor_sleep / stress / soreness /
 * low_appetite. Without that signal, every reading lands at `neutral`. The
 * home tab uses this hook to decide whether to show a prompt banner asking
 * the user to log today's state.
 *
 * Reads `recent_state_logs` directly (RLS: own rows only). We use the row's
 * `created_at >= today user-local midnight` as the "today" filter — same
 * shape the spec expects.
 */
import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

interface UseRecentStateTodayResult {
  loggedToday: boolean;
  /** Underlying row id when logged — convenient for "edit today's state" later. */
  todayRowId: string | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

/** Local-day cutoff (the user's device timezone) — start of today. */
function startOfTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}T00:00:00`;
}

export function useRecentStateToday(): UseRecentStateTodayResult {
  const { user, isLoading: authLoading } = useAuth();
  const [loggedToday, setLoggedToday] = useState(false);
  const [todayRowId, setTodayRowId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setLoggedToday(false);
      setTodayRowId(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    const { data, error: dbError } = await supabase
      .from('recent_state_logs')
      .select('id, created_at')
      .eq('user_id', user.id)
      .gte('created_at', startOfTodayISO())
      .order('created_at', { ascending: false })
      .limit(1);

    if (dbError) {
      setError(new Error(dbError.message));
      setLoggedToday(false);
      setTodayRowId(null);
    } else {
      const rows = (data ?? []) as Array<{ id: string }>;
      const row = rows[0];
      setLoggedToday(Boolean(row));
      setTodayRowId(row?.id ?? null);
    }
    setIsLoading(false);
  }, [user, authLoading]);

  // useFocusEffect doubles as the mount loader and the "user just saved
  // subjective state, recheck whether today is logged" trigger so the
  // prompt disappears on return without a manual refresh.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { loggedToday, todayRowId, isLoading, error, refetch: load };
}
