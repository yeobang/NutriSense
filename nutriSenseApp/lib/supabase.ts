// react-native-url-polyfill must be imported before @supabase/supabase-js.
// It patches the global URL/URLSearchParams used by the Supabase auth client,
// which is required in React Native (Node's URL is not available at runtime).
import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Database } from '@/types/database';

// ---------------------------------------------------------------------------
// Environment variable validation
//
// EXPO_PUBLIC_* variables are inlined by the Expo bundler at build time.
// They must be present in .env.local (development) or the CI/CD environment
// (production). Missing values are caught immediately at module load time so
// that failures surface early, not inside a hook or component render.
// ---------------------------------------------------------------------------
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    '[NutriSense] Missing Supabase environment variables.\n' +
      'Create nutriSenseApp/.env.local with:\n' +
      '  EXPO_PUBLIC_SUPABASE_URL=<your-project-url>\n' +
      '  EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>\n' +
      'Never commit the anon key directly — use .env.local (git-ignored).'
  );
}

// ---------------------------------------------------------------------------
// Singleton Supabase client
//
// - Typed against the Database interface so all queries are type-safe.
// - Uses AsyncStorage for session persistence across app restarts.
// - autoRefreshToken: the client automatically refreshes JWTs before expiry.
// - detectSessionInUrl: disabled (not applicable in React Native; for web only).
// ---------------------------------------------------------------------------
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// ---------------------------------------------------------------------------
// Security contract:
//
// - The anon key is safe to bundle in the mobile app; it is scoped to
//   RLS-permitted operations only.
// - The service_role key MUST NEVER appear in this file or anywhere in
//   nutriSenseApp/. It lives only in /backend-api (server-side).
// - All writes that require service_role go through /backend-api:
//     POST /v1/ocr/normalize
//     POST /v1/supplements/log
//     POST /v1/analysis/run
// ---------------------------------------------------------------------------
