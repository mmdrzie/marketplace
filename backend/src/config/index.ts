/**
 * Managed Postgres (Supabase, Neon, RDS…) requires TLS; the local
 * docker-compose database does not. DB_SSL can force either way, otherwise the
 * host decides so a developer never has to configure this locally.
 */
function resolveDbSsl(flag: string | undefined, url: string | undefined): boolean {
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return !['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(host);
  } catch {
    return true;
  }
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:3000').split(',')[0].trim(),
  frontendOrigins: (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),

  database: {
    url: process.env.DATABASE_URL,
    // Session/direct connection used only by the migration runner. Supavisor's
    // transaction pooler (port 6543) cannot hold advisory locks across
    // statements, so migrations need port 5432 (or a direct connection).
    directUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
    ssl: resolveDbSsl(process.env.DB_SSL, process.env.DATABASE_URL),
    poolMin: parseInt(process.env.DB_POOL_MIN || '2', 10),
    poolMax: parseInt(process.env.DB_POOL_MAX || '10', 10),
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  },

  email: {
    provider: process.env.EMAIL_PROVIDER || 'console',
    from: process.env.EMAIL_FROM || 'noreply@marketplace.com',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
  },

  sms: {
    provider: process.env.SMS_PROVIDER || 'console',
    kavenegar: {
      apiKey: process.env.KAVENEGAR_API_KEY || '',
      sender: process.env.KAVENEGAR_SENDER || '',
    },
  },

  storage: {
    provider: process.env.STORAGE_PROVIDER || 'local',
    s3: {
      accessKey: process.env.S3_ACCESS_KEY || '',
      secretKey: process.env.S3_SECRET_KEY || '',
      bucket: process.env.S3_BUCKET || 'marketplace-images',
      endpoint: process.env.S3_ENDPOINT || '',
      // Public base for direct links. Supabase needs its object path here:
      // https://<ref>.supabase.co/storage/v1/object/public/<bucket>
      publicBaseUrl: process.env.S3_PUBLIC_URL || '',
      // Path-style addressing is required by Supabase Storage and MinIO.
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
      region: process.env.S3_REGION || 'ir-thr-at1',
    },
  },

  supabase: {
    url: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || '',
  },

  payment: {
    provider: process.env.PAYMENT_PROVIDER || 'noop',
    zarinpal: {
      merchantId: process.env.ZARINPAL_MERCHANT_ID || '',
      callbackUrl: process.env.ZARINPAL_CALLBACK_URL || '',
    },
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || '',
  },

  auth: {
    singleSession: process.env.AUTH_SINGLE_SESSION === 'true',
  },

  rateLimits: {
    global: { limit: parseInt(process.env.GLOBAL_RATE_LIMIT || '100', 10), window: parseInt(process.env.GLOBAL_RATE_WINDOW || '60', 10) },
    admin: { limit: parseInt(process.env.ADMIN_RATE_LIMIT || '30', 10), window: parseInt(process.env.ADMIN_RATE_WINDOW || '60', 10) },
    login: { limit: parseInt(process.env.LOGIN_RATE_LIMIT || '5', 10), window: parseInt(process.env.LOGIN_RATE_WINDOW || '900', 10) },
    register: { limit: parseInt(process.env.REGISTER_RATE_LIMIT || '20', 10), window: parseInt(process.env.REGISTER_RATE_WINDOW || '3600', 10) },
    otpSend: { limit: parseInt(process.env.OTP_SEND_RATE_LIMIT || '3', 10), window: parseInt(process.env.OTP_SEND_RATE_WINDOW || '3600', 10) },
    otpVerify: { limit: parseInt(process.env.OTP_VERIFY_RATE_LIMIT || '10', 10), window: parseInt(process.env.OTP_VERIFY_RATE_WINDOW || '900', 10) },
    forgotPassword: { limit: parseInt(process.env.FORGOT_RATE_LIMIT || '3', 10), window: parseInt(process.env.FORGOT_RATE_WINDOW || '3600', 10) },
    verifyEmail: { limit: parseInt(process.env.VERIFY_EMAIL_RATE_LIMIT || '5', 10), window: parseInt(process.env.VERIFY_EMAIL_RATE_WINDOW || '86400', 10) },
    googleVerify: { limit: parseInt(process.env.GOOGLE_VERIFY_RATE_LIMIT || '10', 10), window: parseInt(process.env.GOOGLE_VERIFY_RATE_WINDOW || '900', 10) },
    googleResend: { limit: parseInt(process.env.GOOGLE_RESEND_RATE_LIMIT || '3', 10), window: parseInt(process.env.GOOGLE_RESEND_RATE_WINDOW || '3600', 10) },
    googleLink: { limit: parseInt(process.env.GOOGLE_LINK_RATE_LIMIT || '5', 10), window: parseInt(process.env.GOOGLE_LINK_RATE_WINDOW || '900', 10) },
    businessProfile: { limit: parseInt(process.env.BUSINESS_PROFILE_RATE_LIMIT || '5', 10), window: parseInt(process.env.BUSINESS_PROFILE_RATE_WINDOW || '900', 10) },
    publishListing: { limit: parseInt(process.env.PUBLISH_LISTING_RATE_LIMIT || '10', 10), window: parseInt(process.env.PUBLISH_LISTING_RATE_WINDOW || '86400', 10) },
    createConversation: { limit: parseInt(process.env.CONVERSATION_RATE_LIMIT || '30', 10), window: parseInt(process.env.CONVERSATION_RATE_WINDOW || '3600', 10) },
    sendMessage: { limit: parseInt(process.env.MESSAGE_RATE_LIMIT || '60', 10), window: parseInt(process.env.MESSAGE_RATE_WINDOW || '60', 10) },
    articleView: { limit: parseInt(process.env.ARTICLE_VIEW_RATE_LIMIT || '30', 10), window: parseInt(process.env.ARTICLE_VIEW_RATE_WINDOW || '60', 10) },
    ai: { limit: parseInt(process.env.AI_RATE_LIMIT || '10', 10), window: parseInt(process.env.AI_RATE_WINDOW || '60', 10) },
    voice: { limit: parseInt(process.env.VOICE_RATE_LIMIT || '20', 10), window: parseInt(process.env.VOICE_RATE_WINDOW || '60', 10) },
  },

  stt: {
    serviceUrl: (process.env.STT_SERVICE_URL || 'http://127.0.0.1:2700').replace(/\/+$/, ''),
    maxBytes: parseInt(process.env.STT_MAX_BYTES || '8000000', 10),
    timeoutMs: parseInt(process.env.STT_TIMEOUT_MS || '20000', 10),
    sharedSecret: process.env.STT_SHARED_SECRET || '',
  },
} as const;
