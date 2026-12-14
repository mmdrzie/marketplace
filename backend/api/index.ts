import { handle } from 'hono/vercel';
import app from '../src/app.js';
import { assertProductionConfig } from '../src/config/validate.js';

// Fail loudly on a missing/weak JWT secret or an unsafe storage provider.
assertProductionConfig();

// Single source of truth: the Vercel function uses the exact same middleware
// stack as the long-running Node server (CSRF, security headers, body limits,
// request IDs, admin rate limit). Previously this file only applied CORS.
export const GET = handle(app);
export const POST = handle(app);
export const PUT = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
export const OPTIONS = handle(app);
