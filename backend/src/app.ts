import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { bodyLimit } from 'hono/body-limit';
import { corsMiddleware } from './middleware/cors.js';
import { errorHandler } from './middleware/errorHandler.js';
import { rateLimiter } from './middleware/rateLimiter.js';
import { securityHeaders } from './middleware/security.js';
import { maintenanceMode } from './middleware/maintenance.js';
import { requestId } from './middleware/requestId.js';
import { apiRouter } from './routes/index.js';
import { docsRouter } from './routes/docs.js';
import { localUploadRouter } from './routes/localUploads.js';
import { config } from './config/index.js';
import { ErrorCode } from './shared/index.js';
import { registerEventHandlers } from './bootstrap/EventRegistration.js';

registerEventHandlers();

const app = new Hono();

app.use('*', requestId());
app.use('*', corsMiddleware());
app.use('*', csrf({ origin: config.frontendOrigins }));
app.use('*', securityHeaders());
app.onError(errorHandler);
const jsonBodyLimit = bodyLimit({
  maxSize: 1024 * 1024,
  onError: (c) =>
    c.json(
      {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Request body too large' },
      },
      413,
    ),
});

/**
 * Voice clips are deliberately larger than normal JSON bodies (up to
 * `STT_MAX_BYTES`, 8 MB by default). The global 1 MB JSON limit used to reject
 * clips longer than ~32 seconds before the voice route could even run.
 */
const voiceBodyLimit = bodyLimit({
  maxSize: config.stt.maxBytes,
  onError: (c) =>
    c.json(
      {
        success: false,
        error: {
          code: ErrorCode.STT_INVALID_AUDIO,
          message: 'Audio clip is too large.',
        },
      },
      413,
    ),
});

app.use('/api/*', async (c, next) => {
  if (c.req.path.startsWith('/api/v1/voice/')) return next();
  return jsonBodyLimit(c, next);
});
app.use('/api/v1/voice/*', voiceBodyLimit);
app.use('/api/v1/upload/*', bodyLimit({ maxSize: 10 * 1024 * 1024, onError: (c) => c.json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'File too large' } }, 413) }));
// Local storage is a development fallback. Production must use S3; Vercel's
// filesystem is ephemeral, so the route is not registered there.
if (config.storage.provider === 'local' && process.env.VERCEL !== '1') {
  app.use('/uploads/*', bodyLimit({
    maxSize: 10 * 1024 * 1024,
    onError: (c) => c.json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'File too large' } }, 413),
  }));
  app.route('/uploads', localUploadRouter);
}
app.use('/api/*', rateLimiter('global'));
app.use('/api/*', maintenanceMode());
app.use('/api/v1/admin/*', rateLimiter('admin'));

docsRouter.onError(errorHandler);
apiRouter.onError(errorHandler);

app.route('/api/v1', config.nodeEnv === 'production' ? new Hono() : docsRouter);
app.route(config.apiPrefix, apiRouter);

app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${c.req.method} ${c.req.path}` },
    },
    404,
  );
});

export default app;
