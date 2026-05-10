/**
 * Shared mocks for screen-level Jest tests.
 *
 * IMPORTANT: jest.mock() factories cannot reference outer-scope variables
 * unless their names are prefixed with `mock`. Test files that need to
 * inspect call args call `jest.requireMock('@/lib/supabase')` and reach
 * into `.supabase.from().insert.mock` from there.
 */
import React from 'react';

// expo-router: tests don't actually navigate, so a no-op router is enough.
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

// LinearGradient renders a plain View so RTL can find children.
jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { LinearGradient: (p: any) => React.createElement(View, p, p.children) };
});

// Ionicons → text fallback so accessibility queries can still match icons.
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...rest }: any) =>
    React.createElement(Text, { ...rest, accessibilityRole: 'image' }, `[${name}]`);
  return {
    Ionicons: Icon,
    MaterialCommunityIcons: Icon,
    MaterialIcons: Icon,
    Feather: Icon,
  };
});

// Supabase client. The factory must be hermetic (no outer refs); we build a
// fresh stub inside and return it. Tests retrieve it via `jest.requireMock`.
jest.mock('@/lib/supabase', () => {
  const fromTable: any = {
    select: jest.fn(() => fromTable),
    eq: jest.fn(() => fromTable),
    insert: jest.fn(() => Promise.resolve({ error: null })),
    // Supabase's update() returns a chainable builder that's also awaitable.
    // Mimic that so tests can write `.update(payload).eq('id', x)` and have
    // both the eq filter recorded AND the await resolve cleanly.
    update: jest.fn(() => {
      const builder: any = {
        eq: jest.fn(() => Promise.resolve({ error: null })),
      };
      // Also make the builder itself awaitable so `await update(payload)`
      // (no .eq) doesn't hang. Default to error: null.
      builder.then = (resolve: any) => resolve({ error: null });
      return builder;
    }),
  };
  return {
    supabase: {
      from: jest.fn(() => fromTable),
    },
  };
});

// AuthContext: provide a real user id by default.
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'test-user-id', email: 'test@example.test' },
    session: null,
    signOut: jest.fn(),
  }),
}));

// LanguageContext: Korean by default.
jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'ko', setLanguage: jest.fn() }),
}));

// AsyncStorage shim.
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

/**
 * Helper: grab the supabase insert mock fn so tests can assert on call args.
 * Each test file calls this lazily after jest.mock has been applied.
 */
export function getSupabaseInsertMock(): jest.Mock {
  const mod: any = jest.requireMock('@/lib/supabase');
  return mod.supabase.from().insert as jest.Mock;
}
