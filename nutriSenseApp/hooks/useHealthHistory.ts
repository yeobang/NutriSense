import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

export interface RecoveryHistoryRow {
  id: string;
  as_of: string;
  recovery_status: string;
  uncertainty_level: string;
  caution_signals: unknown[];
  suggested_focus_areas: string[];
  created_at: string;
}

export interface RecentStateHistoryRow {
  id: string;
  fatigue: boolean;
  poor_sleep: boolean;
  stress: boolean;
  soreness: boolean;
  low_appetite: boolean;
  custom_note: string | null;
  created_at: string;
}

export interface WearableMetricHistoryRow {
  id: string;
  metric_date: string;
  source: string;
  sleep_hours: number | null;
  resting_hr_bpm: number | null;
  hrv_sdnn_ms: number | null;
  training_load_7d: number | null;
}

export interface WearableConnectionRow {
  id: string;
  source: string;
  last_synced_at: string | null;
  last_attempted_at: string | null;
  last_error: string | null;
  created_at: string;
}

interface UseHealthHistoryResult {
  recovery: RecoveryHistoryRow[];
  recentState: RecentStateHistoryRow[];
  wearable: WearableMetricHistoryRow[];
  connections: WearableConnectionRow[];
  noWearDays: string[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function recentDateWindow(days: number): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = 0; i < days; i += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function useHealthHistory(days = 90): UseHealthHistoryResult {
  const { user, isLoading: authLoading } = useAuth();
  const [recovery, setRecovery] = useState<RecoveryHistoryRow[]>([]);
  const [recentState, setRecentState] = useState<RecentStateHistoryRow[]>([]);
  const [wearable, setWearable] = useState<WearableMetricHistoryRow[]>([]);
  const [connections, setConnections] = useState<WearableConnectionRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setRecovery([]);
      setRecentState([]);
      setWearable([]);
      setConnections([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    const since = daysAgoISO(days);

    const [recoveryResp, recentResp, wearableResp, connectionResp] = await Promise.all([
      supabase
        .from('recovery_summaries')
        .select('id, as_of, recovery_status, uncertainty_level, caution_signals, suggested_focus_areas, created_at')
        .eq('user_id', user.id)
        .gte('as_of', since)
        .order('as_of', { ascending: false })
        .limit(days),
      supabase
        .from('recent_state_logs')
        .select('id, fatigue, poor_sleep, stress, soreness, low_appetite, custom_note, created_at')
        .eq('user_id', user.id)
        .gte('created_at', `${since}T00:00:00`)
        .order('created_at', { ascending: false })
        .limit(days),
      supabase
        .from('wearable_daily_metrics')
        .select('id, metric_date, source, sleep_hours, resting_hr_bpm, hrv_sdnn_ms, training_load_7d')
        .eq('user_id', user.id)
        .gte('metric_date', since)
        .order('metric_date', { ascending: false })
        .limit(days),
      supabase
        .from('wearable_connections')
        .select('id, source, last_synced_at, last_attempted_at, last_error, created_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false }),
    ]);

    const dbError = recoveryResp.error || recentResp.error || wearableResp.error || connectionResp.error;
    if (dbError) {
      setError(new Error(dbError.message));
      setRecovery([]);
      setRecentState([]);
      setWearable([]);
      setConnections([]);
    } else {
      setRecovery((recoveryResp.data as RecoveryHistoryRow[]) ?? []);
      setRecentState((recentResp.data as RecentStateHistoryRow[]) ?? []);
      setWearable((wearableResp.data as WearableMetricHistoryRow[]) ?? []);
      setConnections((connectionResp.data as WearableConnectionRow[]) ?? []);
    }
    setIsLoading(false);
  }, [authLoading, days, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const wearableDates = new Set(wearable.map((row) => row.metric_date));
  const noWearDays = recentDateWindow(Math.min(days, 14)).filter(
    (date) => !wearableDates.has(date),
  );

  return {
    recovery,
    recentState,
    wearable,
    connections,
    noWearDays,
    isLoading: isLoading || authLoading,
    error,
    refetch: load,
  };
}
