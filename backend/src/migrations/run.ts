import 'dotenv/config';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import pg from 'pg';
import { config } from '../config/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '../../migrations');

const LOCK_ID = 20240715;

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex');
}

/** host:port/db without credentials, safe to log. */
function describeTarget(raw: string | undefined): string {
  if (!raw) return '(DATABASE_URL is not set)';
  try {
    const url = new URL(raw);
    return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return '(DATABASE_URL could not be parsed)';
  }
}

function isTransactionPooler(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    // Supavisor's transaction mode listens on 6543; migrations need the
    // session pooler or the direct connection on 5432.
    return new URL(raw).port === '6543';
  } catch {
    return false;
  }
}

async function runMigrations() {
  const target = config.database.directUrl;
  console.log(`[migrate] target ${describeTarget(target)}`);
  if (isTransactionPooler(target)) {
    console.warn(
      '[migrate] port 6543 is the transaction pooler. DDL and advisory locks ' +
        'need a session connection: set DIRECT_URL to the session pooler or ' +
        'the direct database URL (port 5432).',
    );
  }

  const pool = new pg.Pool({
    connectionString: target,
    max: 1,
    ssl: config.database.ssl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15_000,
    application_name: 'marketplace-migrations',
  });
  const client = await pool.connect();

  try {
    // Supabase installs extensions into the `extensions` schema. Including it
    // in the session search_path lets `gin_trgm_ops` and friends resolve while
    // migrations run; it is harmless on plain PostgreSQL.
    await client.query("SELECT set_config('search_path', 'public,extensions', false)");

    const locked = await client.query('SELECT pg_try_advisory_lock($1)', [LOCK_ID]);
    if (!locked.rows[0]?.pg_try_advisory_lock) {
      console.log('[skip] Another migration instance is running — skipping.');
      return;
    }
    const lockAcquired = true;

    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS _migrations (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          checksum TEXT DEFAULT NULL
        )
      `);
      // add checksum column if missing on existing table
      await client.query(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='_migrations' AND column_name='checksum') THEN
            ALTER TABLE _migrations ADD COLUMN checksum TEXT DEFAULT NULL;
          END IF;
        END $$;
      `);

      const files = readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      const { rows: applied } = await client.query(
        'SELECT name, checksum FROM _migrations'
      );
      const appliedMap = new Map<string, string | null>(
        applied.map((r: { name: string; checksum: string | null }) => [r.name, r.checksum])
      );

      for (const file of files) {
        const sql = readFileSync(join(migrationsDir, file), 'utf-8');
        const hash = sha256(sql);

        if (appliedMap.has(file)) {
          const prev = appliedMap.get(file);
          if (prev !== null && prev !== hash) {
            console.warn(
              `[warn] ${file} — file content changed since last applied (checksum mismatch). ` +
                'Re-run of an already-applied migration is not performed automatically. ' +
                'Review changes and add a new migration if needed.'
            );
          } else {
            console.log(`[skip] ${file} — already applied`);
          }
          continue;
        }

        console.log(`[apply] ${file}...`);

        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            'INSERT INTO _migrations (name, checksum) VALUES ($1, $2)',
            [file, hash]
          );
          await client.query('COMMIT');
          console.log(`[done]  ${file}`);
        } catch (err) {
          await client.query('ROLLBACK');
          const pgErr = err as { code?: string; message?: string };
          // already-applied / non-critical errors
          // Only "already exists" errors are safe to skip. Data/schema errors
          // (23505, 42703, 42601, 42804) must fail the migration: silently
          // marking them applied caused real schema drift in production.
          const SKIP_CODES = ['42P07', '42710'];
          if (SKIP_CODES.includes(pgErr.code ?? '')) {
            console.log(`[skip] ${file} — ${pgErr.message}`);
            // mark as applied anyway so it's not retried
            await client.query(
              'INSERT INTO _migrations (name, checksum) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
              [file, hash]
            );
          } else {
            console.error(`[fail]  ${file}:`, pgErr.message);
            throw err;
          }
        }
      }

      console.log('\nAll migrations applied successfully.');
    } finally {
      if (lockAcquired) {
        await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
