import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { Tables } from '@/types/database';

// ---------------------------------------------------------------------------
// useSupplementLogs — read-only hook for the authenticated user's supplement logs.
//
// Fetches from:
//   public.supplement_logs  (RLS: own rows only)
//   public.nutrient_entries (RLS: own rows via supplement_logs join)
//
// Write paths — INTENTIONALLY BLOCKED. See write guard functions below.
//
// Why writes are blocked here:
//   supplement_logs + nutrient_entries creation requires multi-table
//   coordination that must happen in a single transaction with service_role:
//     1. INSERT supplement_logs
//     2. INSERT nutrient_entries (each ingredient)
//     3. UPDATE ocr_sessions SET status = 'reviewed'
//     4. INSERT api_idempotency_keys (deduplication record)
//   Direct Supabase writes from the app can't perform steps 3–4 (service_role
//   ops) and would bypass idempotency guarantees. All supplement log creation
//   must go through POST /v1/supplements/log on /backend-api.
//   Reference: docs/product/api-contracts.md
//
// Loading states:
//   isLoading: true  → show skeleton list
//   logs: []         → user has no supplements yet (empty state)
//   error: Error     → network or auth error
// ---------------------------------------------------------------------------

export type SupplementLog = Tables<'supplement_logs'>;
export type NutrientEntry = Tables<'nutrient_entries'>;

export type SupplementLogWithEntries = SupplementLog & {
  nutrient_entries: NutrientEntry[];
};

interface UseSupplementLogsResult {
  logs: SupplementLogWithEntries[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  /**
   * @intentionally-blocked
   * Supplement log creation must go through POST /v1/supplements/log on /backend-api.
   * Calling this function always throws. It is typed here to surface the guard at
   * call sites rather than failing silently at the DB level.
   */
  insertSupplementLog: () => never;
  /**
   * @intentionally-blocked
   * Supplement log updates (name, quantity, notes, frequency) should be routed
   * through /backend-api to ensure nutrient_entries stay in sync.
   * Calling this function always throws.
   */
  updateSupplementLog: () => never;
}

export function useSupplementLogs(): UseSupplementLogsResult {
  const { user, isLoading: authLoading } = useAuth();
  const [logs, setLogs] = useState<SupplementLogWithEntries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchLogs = useCallback(async () => {
    if (authLoading) return;

    if (!user) {
      setLogs([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    const { data, error: dbError } = await supabase
      .from('supplement_logs')
      .select(
        `
        *,
        nutrient_entries (*)
        `
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (dbError) {
      setError(new Error(dbError.message));
      setLogs([]);
    } else {
      setLogs((data as SupplementLogWithEntries[]) ?? []);
    }

    setIsLoading(false);
  }, [user?.id, authLoading]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return {
    logs,
    isLoading: isLoading || authLoading,
    error,
    refetch: fetchLogs,

    // -------------------------------------------------------------------------
    // Write guards — always throw.
    //
    // These are intentionally included in the hook's return value so that
    // future engineers see the guard immediately at the call site, rather than
    // discovering the constraint by hitting an RLS error or a broken
    // transaction at runtime.
    //
    // Unblock by: implementing POST /v1/supplements/log in /backend-api and
    // calling it via an API client in the relevant screen, then removing these
    // guards. Track in docs/product/portfolio-log.md when unblocked.
    // -------------------------------------------------------------------------
    insertSupplementLog: (): never => {
      throw new Error(
        '[NutriSense] Write disabled until backend idempotency implemented.\n' +
          'Use POST /v1/supplements/log via /backend-api instead of direct Supabase insert.\n' +
          'Reason: multi-table transaction (supplement_logs + nutrient_entries + ' +
          'ocr_sessions status + api_idempotency_keys) requires service_role coordination.'
      );
    },

    updateSupplementLog: (): never => {
      throw new Error(
        '[NutriSense] Write disabled. Supplement log updates must route through ' +
          '/backend-api to keep nutrient_entries in sync.'
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Write guards for other tables — callable independently of the hook.
//
// Import these where you need to surface the "not yet" error at the call site.
// ---------------------------------------------------------------------------

/**
 * @intentionally-blocked
 * Analysis runs are triggered exclusively by POST /v1/analysis/run on /backend-api.
 * The backend reads all supplement_logs + nutrient_entries, builds input_snapshot,
 * and creates the analysis_run row with service_role. The mobile app must NOT
 * insert into analysis_runs directly.
 */
export function insertAnalysisRun(): never {
  throw new Error(
    '[NutriSense] Write disabled. Analysis runs are created via POST /v1/analysis/run ' +
      'on /backend-api. Direct inserts bypass input_snapshot construction and rules_version pinning.'
  );
}

/**
 * @intentionally-blocked
 * nutrient_entries rows are created as part of the POST /v1/supplements/log
 * transaction on /backend-api. They must not be created independently because:
 *   - match_confidence and source_text are set by the normalization pipeline
 *   - the write must be atomic with supplement_logs creation
 */
export function insertNutrientEntry(): never {
  throw new Error(
    '[NutriSense] Write disabled. nutrient_entries are created by /backend-api ' +
      'as part of the POST /v1/supplements/log transaction.'
  );
}
