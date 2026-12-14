#!/usr/bin/env node
/**
 * Disable the demo accounts that older migrations used to create.
 *
 * This is intentionally NOT a migration: migrations also run in fresh
 * development databases where these accounts are still useful. Run it once
 * against a real environment before launch:
 *
 *   node scripts/disable-dev-seeds.mjs --yes
 *
 * It never deletes rows (listings/messages may reference them); it suspends the
 * accounts and replaces their password hash with a non-bcrypt marker so no
 * known password can be used.
 */
import 'dotenv/config';
import pg from 'pg';

const SEED_EMAILS = [
  'admin@marketplace.com',
  'demo@marketplace.com',
  'dealer@marketplace.com',
  'agency@marketplace.com',
  'store@marketplace.com',
];

// E2E/audit fixtures created by older scripts or tests. They must never be
// usable on a public deployment either.
const SEED_EMAIL_PATTERNS = [
  '%@bazaar.local',
  'e2e-%@test.local',
  'test%@test.com',
];

if (!process.argv.includes('--yes')) {
  console.error('Refusing to change accounts without --yes. Re-run with --yes.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
  max: 1,
});

try {
  const { rows } = await pool.query(
    `UPDATE users
        SET status = 'suspended',
            password_hash = 'disabled-' || gen_random_uuid()::text,
            has_password = false,
            updated_at = NOW()
      WHERE lower(email) = ANY($1::text[])
         OR lower(email) LIKE ANY($2::text[])
      RETURNING email`,
    [SEED_EMAILS, SEED_EMAIL_PATTERNS],
  );
  console.log(`[seeds] disabled ${rows.length} account(s): ${rows.map((r) => r.email).join(', ') || 'none'}`);
} catch (err) {
  console.error('[seeds] failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
