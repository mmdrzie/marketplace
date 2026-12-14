#!/usr/bin/env node
/**
 * Create (or promote) a production admin account.
 *
 * Usage (from backend/):
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='strong-password' \
 *     node scripts/create-admin.mjs
 *
 * The password must be at least 12 characters. No password is stored in the
 * repository and none is printed by this script.
 */
import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
const name = (process.env.ADMIN_NAME || 'مدیر سایت').trim();

if (!email || !email.includes('@')) {
  console.error('ADMIN_EMAIL is required and must be a valid email.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('ADMIN_PASSWORD is required and must be at least 12 characters.');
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
  const passwordHash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query(
    `INSERT INTO users (id, email, password_hash, name, role, status, email_verified_at, phone_verified_at, has_password)
     VALUES (gen_random_uuid(), $1, $2, $3, 'admin', 'active', NOW(), NOW(), true)
     ON CONFLICT (email) WHERE deleted_at IS NULL DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           name = EXCLUDED.name,
           role = 'admin',
           status = 'active',
           email_verified_at = NOW(),
           phone_verified_at = COALESCE(users.phone_verified_at, NOW()),
           has_password = true,
           updated_at = NOW()
     RETURNING id, email`,
    [email, passwordHash, name],
  );
  console.log(`[admin] ready: ${rows[0].email} (${rows[0].id})`);
} catch (err) {
  console.error('[admin] failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
