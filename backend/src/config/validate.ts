/**
 * Central production configuration checks.
 *
 * Both entrypoints (long-running `src/index.ts` and Vercel's `api/index.ts`)
 * call this before serving traffic so a misconfigured deployment fails loudly
 * instead of silently falling back to console/noop/local providers.
 */
export function assertProductionConfig(): void {
  if (process.env.NODE_ENV !== 'production') return;

  const secret = process.env.JWT_SECRET || '';
  if (secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }

  const emailProvider = process.env.EMAIL_PROVIDER || 'console';
  if (emailProvider === 'console' || emailProvider === 'noop') {
    throw new Error(
      'EMAIL_PROVIDER must be a real provider in production (console/noop would only log verification links).',
    );
  }

  const smsProvider = process.env.SMS_PROVIDER || 'console';
  if (smsProvider === 'console' || smsProvider === 'noop') {
    throw new Error(
      'SMS_PROVIDER must be a real provider in production (console/noop would only log OTPs).',
    );
  }

  const paymentProvider = process.env.PAYMENT_PROVIDER || 'noop';
  if (paymentProvider === 'noop') {
    throw new Error(
      'PAYMENT_PROVIDER=noop is not allowed in production: deposits and subscriptions would complete without money.',
    );
  }

  const storageProvider = process.env.STORAGE_PROVIDER || 'local';
  if (storageProvider === 'local') {
    if (process.env.VERCEL === '1' || process.env.ALLOW_LOCAL_STORAGE !== 'true') {
      throw new Error(
        'STORAGE_PROVIDER=local is not allowed in production: uploads are stored on the instance filesystem. Set STORAGE_PROVIDER=s3 (or explicitly allow local storage).',
      );
    }
  }

  const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || '').trim();
  if (allowedDevOrigins && process.env.NODE_ENV === 'production') {
    console.warn(`[config] ALLOWED_DEV_ORIGINS is set in production: ${allowedDevOrigins}`);
  }
}
