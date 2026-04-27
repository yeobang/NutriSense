import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { Tables } from '@/types/database';

// ---------------------------------------------------------------------------
// useProfile — read-only hook for the authenticated user's profile row.
//
// Fetches from: public.profiles (RLS: own row only)
// Write path:   NOT available here. Profile updates go through the profile-
//               setup screen, which calls supabase.from('profiles').update()
//               directly (permitted by RLS for own row). This hook is read-only.
//
// Loading states:
//   isLoading: true  → skeleton should be shown (initial fetch or refetch)
//   profile: null    → user has not yet completed profile setup (no row exists)
//   error: Error     → network error or RLS violation
// ---------------------------------------------------------------------------

export type Profile = Tables<'profiles'>;

interface UseProfileResult {
  profile: Profile | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useProfile(): UseProfileResult {
  const { user, isLoading: authLoading } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchProfile = useCallback(async () => {
    // Don't fetch until auth is resolved.
    if (authLoading) return;

    if (!user) {
      setProfile(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    const { data, error: dbError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle(); // maybeSingle() returns null (not an error) if no row yet

    if (dbError) {
      setError(new Error(dbError.message));
      setProfile(null);
    } else {
      setProfile(data ?? null);
    }

    setIsLoading(false);
  }, [user?.id, authLoading]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  return { profile, isLoading: isLoading || authLoading, error, refetch: fetchProfile };
}
