import type { MiddlewareHandler } from 'hono';
import { getDb } from '../config/database.js';

let cached: { value: boolean; at: number } = { value: false, at: 0 };
const TTL_MS = 30_000;

async function maintenanceEnabled(): Promise<boolean> {
  if (Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const db = await getDb();
    const { rows } = await db.query('SELECT maintenance_mode FROM app_settings ORDER BY id ASC LIMIT 1');
    cached = { value: (rows[0] as { maintenance_mode?: boolean } | undefined)?.maintenance_mode === true, at: Date.now() };
  } catch {
    cached = { value: false, at: Date.now() };
  }
  return cached.value;
}

/**
 * Admin can enable maintenance mode from /admin/settings. Authentication and
 * the admin API stay reachable so the operator can turn it off again.
 */
export function maintenanceMode(): MiddlewareHandler {
  return async (c, next) => {
    const path = c.req.path;
    if (
      path.startsWith('/api/v1/admin') ||
      path.startsWith('/api/v1/auth') ||
      path.startsWith('/api/v1/health') ||
      path.startsWith('/api/v1/docs')
    ) {
      return next();
    }
    if (await maintenanceEnabled()) {
      return c.json(
        { success: false, error: { code: 'MAINTENANCE', message: 'سایت موقتاً در حال به‌روزرسانی است.' } },
        503,
      );
    }
    return next();
  };
}
