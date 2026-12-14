// Integration test setup — requires DATABASE_URL to be set
// Run: npx vitest run --config vitest.integration.ts

import { beforeAll, afterAll } from 'vitest';

const DB_URL = process.env.DATABASE_URL;

/**
 * Refuse to run destructive integration tests against a remote database
 * unless the operator explicitly opts in. This has already prevented the suite
 * from touching the production Supabase project.
 */
export function setup() {
  if (!DB_URL) return;
  let host = '';
  try {
    host = new URL(DB_URL).hostname;
  } catch {
    return;
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '::1', 'postgres', 'db']);
  if (!localHosts.has(host) && process.env.ALLOW_REMOTE_TEST_DB !== '1') {
    throw new Error(
      `Refusing to run integration tests against remote host "${host}". ` +
      'Use a local test database or set ALLOW_REMOTE_TEST_DB=1 explicitly.',
    );
  }
}

export function skipIfNoDb() {
  // describe.runIf runs tests when condition is true
  return !!DB_URL && !DB_URL.includes('USER:PASSWORD');
}

export function getDbConfig() {
  return {
    connectionString: DB_URL,
    ssl: DB_URL?.includes('localhost') ? false : { rejectUnauthorized: false },
  };
}
