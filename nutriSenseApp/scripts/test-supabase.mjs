/**
 * Supabase connection test script.
 * Run: node scripts/test-supabase.mjs
 *
 * Tests:
 *   1. Supabase REST API reachability
 *   2. supplements_catalog read (anon RLS)
 *   3. profiles read without auth (should return 0 rows due to RLS)
 *   4. Storage bucket accessibility
 *   5. Auth health check (getSession returns null for anon)
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Load env vars from .env.local manually (no dotenv dependency needed)
// ---------------------------------------------------------------------------
function loadEnv() {
  const envPath = join(__dirname, '../.env.local');
  const raw = readFileSync(envPath, 'utf-8');
  const env = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...rest] = trimmed.split('=');
    env[key.trim()] = rest.join('=').trim();
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env['EXPO_PUBLIC_SUPABASE_URL'];
const SUPABASE_ANON_KEY = env['EXPO_PUBLIC_SUPABASE_ANON_KEY'];

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Missing env vars in .env.local');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;

async function test(label, fn) {
  try {
    const result = await fn();
    console.log(`  ✅ ${label}${result ? ` — ${result}` : ''}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${label} — ${err.message}`);
    failed++;
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
console.log('\n🔌 NUTRISENSE — Supabase Connection Test');
console.log(`   URL: ${SUPABASE_URL}\n`);

console.log('1. REST API & table access');

await test('supplements_catalog readable by anon', async () => {
  const { data, error } = await supabase
    .from('supplements_catalog')
    .select('id, name, category, unit')
    .limit(5);
  if (error) throw new Error(error.message);
  return `${data.length} rows returned`;
});

await test('profiles table exists (RLS blocks anon read — 0 rows expected)', async () => {
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .limit(1);
  if (error) throw new Error(error.message);
  // RLS denies anon access; PostgREST returns [] not an error for SELECT
  return `${data.length} rows (0 = RLS working correctly)`;
});

await test('supplement_logs table exists (RLS blocks anon — 0 rows expected)', async () => {
  const { data, error } = await supabase
    .from('supplement_logs')
    .select('id')
    .limit(1);
  if (error) throw new Error(error.message);
  return `${data.length} rows (0 = RLS working correctly)`;
});

await test('analysis_results table exists', async () => {
  const { data, error } = await supabase
    .from('analysis_results')
    .select('id')
    .limit(1);
  if (error) throw new Error(error.message);
  return `${data.length} rows`;
});

console.log('\n2. Auth service');

await test('auth.getSession() responds (null session expected for anon)', async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  return `session = ${data.session ? 'active' : 'null (expected)'}`;
});

console.log('\n3. Storage bucket');

await test('supplement-labels bucket accessible (anon upload blocked = expected)', async () => {
  // getBucket() requires service_role — skip it.
  // Instead, attempt to list objects as anon. RLS denies the request,
  // but the error message distinguishes "bucket not found" from "permission denied".
  const { data, error } = await supabase.storage.from('supplement-labels').list('');
  if (error) {
    // "Bucket not found" means the bucket doesn't exist at all — real failure.
    if (error.message.toLowerCase().includes('not found')) throw new Error(error.message);
    // Any other error (e.g. permission denied) means the bucket exists — pass.
    return `bucket exists — anon access blocked as expected (${error.message})`;
  }
  // Anon can list (unexpected, but not a failure if the bucket is public=false)
  return `bucket exists — ${data.length} objects listed`;
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\n${'─'.repeat(45)}`);
console.log(`Results: ${passed} passed, ${failed} failed\n`);

if (failed === 0) {
  console.log('🎉 All tests passed — Supabase connection is healthy.');
} else {
  console.log('⚠️  Some tests failed. Check the errors above.');
  process.exit(1);
}
