import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';

export type SupplementAdherenceLog = Tables<'supplement_adherence_logs'>;

function localDateISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface UseSupplementAdherenceTodayResult {
  bySupplementId: Record<string, SupplementAdherenceLog>;
  takenCount: number;
  isLoading: boolean;
  error: Error | null;
  toggleTaken: (supplementLogId: string, nextTaken?: boolean) => Promise<void>;
  refetch: () => Promise<void>;
}

export function useSupplementAdherenceToday(): UseSupplementAdherenceTodayResult {
  const { user, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<SupplementAdherenceLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const today = localDateISO();

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setRows([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    const { data, error: dbError } = await supabase
      .from('supplement_adherence_logs')
      .select('*')
      .eq('user_id', user.id)
      .eq('log_date', today);

    if (dbError) {
      setError(new Error(dbError.message));
      setRows([]);
    } else {
      setRows((data as SupplementAdherenceLog[]) ?? []);
    }
    setIsLoading(false);
  }, [authLoading, today, user]);

  useEffect(() => {
    load();
  }, [load]);

  const bySupplementId = useMemo(() => {
    const out: Record<string, SupplementAdherenceLog> = {};
    for (const row of rows) {
      out[row.supplement_log_id] = row;
    }
    return out;
  }, [rows]);

  const toggleTaken = useCallback(
    async (supplementLogId: string, nextTaken?: boolean) => {
      if (!user) return;
      const existing = bySupplementId[supplementLogId];
      const taken = nextTaken ?? !existing?.taken;
      const now = new Date().toISOString();
      const payload = {
        user_id: user.id,
        supplement_log_id: supplementLogId,
        log_date: today,
        taken,
        taken_at: taken ? now : null,
      };

      setRows((current) => {
        const rest = current.filter((row) => row.supplement_log_id !== supplementLogId);
        return [
          ...rest,
          {
            id: existing?.id ?? `optimistic-${supplementLogId}`,
            created_at: existing?.created_at ?? now,
            updated_at: now,
            skipped_reason: null,
            note: null,
            ...payload,
          } as SupplementAdherenceLog,
        ];
      });

      const { error: dbError } = await (supabase.from('supplement_adherence_logs') as any)
        .upsert(payload, {
          onConflict: 'user_id,supplement_log_id,log_date',
        });

      if (dbError) {
        setError(new Error(dbError.message));
        await load();
        throw dbError;
      }
      await load();
    },
    [bySupplementId, load, today, user],
  );

  return {
    bySupplementId,
    takenCount: rows.filter((row) => row.taken).length,
    isLoading: isLoading || authLoading,
    error,
    toggleTaken,
    refetch: load,
  };
}
