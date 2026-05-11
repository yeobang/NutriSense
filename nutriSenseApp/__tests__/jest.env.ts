/**
 * Runs once before every test module. Inject env vars that are read at
 * module-load time (e.g. EXPO_PUBLIC_BACKEND_API_URL in lib/backend-api.ts)
 * so tests don't need to fight ES-module hoisting to set them.
 *
 * Real values come from .env.local at runtime — this file ONLY sets the
 * test-time placeholder so module top-level code doesn't throw.
 */
process.env.EXPO_PUBLIC_BACKEND_API_URL =
  process.env.EXPO_PUBLIC_BACKEND_API_URL ?? 'https://api.test.nutrisense';
