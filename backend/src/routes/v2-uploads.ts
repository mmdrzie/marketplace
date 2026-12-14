import { Hono } from 'hono';
import { auth } from '../middleware/auth.js';
import { config } from '../config/index.js';
import { AppError } from '../errors.js';
import { publicObjectUrl } from '../utils/storagePublicUrl.js';
import { signLocalUpload } from '../utils/localUploadToken.js';

const router = new Hono();

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
  'application/pdf',
]);

router.post('/presigned', auth(), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  // Accept both spellings (legacy clients sent `content_type`).
  const { filename, contentType, content_type, size } = body as {
    filename?: string;
    contentType?: string;
    content_type?: string;
    size?: number;
  };
  const mime = (contentType || content_type || '').trim();

  if (!filename) throw AppError.validation('Filename is required');
  if (typeof size === 'number' && size > 10 * 1024 * 1024) {
    throw AppError.validation('File too large');
  }
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..') || filename.startsWith('.')) {
    throw AppError.validation('Invalid filename');
  }
  if (!/^[\w.-]+$/.test(filename)) throw AppError.validation('Invalid filename');
  if (mime && !ALLOWED_UPLOAD_TYPES.has(mime)) throw AppError.validation('Unsupported content type');

  const objectKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${filename}`;

  if (config.storage.provider === 'local' || !config.storage.s3.endpoint) {
    const origin = new URL(c.req.url).origin;
    const token = signLocalUpload(objectKey);
    const publicUrl = `${origin}/uploads/${objectKey}?token=${token}`;
    return c.json({ data: { upload_url: publicUrl, method: 'PUT', object_key: objectKey, public_url: publicUrl } });
  }

  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const s3 = new S3Client({
    region: config.storage.s3.region, endpoint: config.storage.s3.endpoint,
    credentials: { accessKeyId: config.storage.s3.accessKey, secretAccessKey: config.storage.s3.secretKey },
    forcePathStyle: config.storage.s3.forcePathStyle,
  });
  const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({
    Bucket: config.storage.s3.bucket, Key: objectKey,
    ContentType: mime || 'application/octet-stream',
  }), { expiresIn: 3600 });

  return c.json({ data: { upload_url: uploadUrl, method: 'PUT', object_key: objectKey, public_url: publicObjectUrl(config.storage.s3, objectKey) } });
});

export { router as uploadV2Router };
