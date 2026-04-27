import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Auth context — provides the current Supabase session and user throughout
// the component tree. The session is bootstrapped on mount by reading the
// persisted JWT from AsyncStorage, then kept in sync via onAuthStateChange.
//
// Usage:
//   const { user, session, isLoading } = useAuth();
//
// isLoading is true during the initial getSession() call. Screens that need
// auth should render a skeleton or null until isLoading is false.
// ---------------------------------------------------------------------------

interface AuthContextType {
  session: Session | null;
  user: User | null;
  /** True during the initial session bootstrap. Show a loading skeleton, not a redirect. */
  isLoading: boolean;
  /** Call to sign out and clear the persisted session. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  isLoading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // 1. Bootstrap: read the persisted session from AsyncStorage.
    //    This completes in <100 ms on most devices.
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setIsLoading(false);
    });

    // 2. Subscribe to auth state changes (sign-in, sign-out, token refresh).
    //    Fires immediately with the current session on subscribe.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      // After the initial getSession resolves, this keeps isLoading in sync
      // if a sign-out or token expiry happens during the app's lifetime.
      setIsLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    // onAuthStateChange will set session to null automatically.
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        isLoading,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  return useContext(AuthContext);
}
