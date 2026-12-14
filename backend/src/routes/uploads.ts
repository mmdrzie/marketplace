import { Hono } from 'hono';
import { auth } from '../middleware/auth.js';
import { config } from '../config/index.js';
import { AppError } from '../errors.js';
import { publicObjectUrl } from '../utils/storagePublicUrl.js';
import { signLocalUpload } from '../utils/localUploadToken.js';

const router = new Hono();

// POST /upload/presigned — generate presigned upload URL for Supabase Storage
const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
]);

router.post('/presigned', auth(), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  // `content_type` is the key the dashboard/ImageUploader used before the
  // generic DocumentUploader; accept both so old clients keep working.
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

  // Prevent path traversal / absolute paths in the filename
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..') || filename.startsWith('.')) {
    throw AppError.validation('Invalid filename');
  }
  if (!/^[\w.-]+$/.test(filename)) {
    throw AppError.validation('Invalid filename');
  }

  if (mime && !ALLOWED_UPLOAD_TYPES.has(mime)) {
    throw AppError.validation('Unsupported content type');
  }

  // Local storage fallback (development only; production must use S3).
  if (config.storage.provider === 'local' || !config.storage.s3.endpoint) {
    const objectKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${filename}`;
    const origin = new URL(c.req.url).origin;
    const token = signLocalUpload(objectKey);
    const publicUrl = `${origin}/uploads/${objectKey}?token=${token}`;
    return c.json({
      success: true,
      data: {
        // Absolute URL: the browser may be on a different origin than the API.
        upload_url: `${publicUrl}`,
        method: 'PUT',
        object_key: objectKey,
        public_url: publicUrl,
      },
    });
  }

  // Supabase Storage (S3-compatible) presigned URL generation
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');

  const s3 = new S3Client({
    region: config.storage.s3.region,
    endpoint: config.storage.s3.endpoint,
    credentials: {
      accessKeyId: config.storage.s3.accessKey,
      secretAccessKey: config.storage.s3.secretKey,
    },
    forcePathStyle: config.storage.s3.forcePathStyle,
  });

  const objectKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${filename}`;

  const command = new PutObjectCommand({
    Bucket: config.storage.s3.bucket,
    Key: objectKey,
    // The browser PUTs the same header; a mismatch invalidates the signature.
    ContentType: mime || 'application/octet-stream',
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });

  return c.json({
    success: true,
    data: {
      upload_url: uploadUrl,
      method: 'PUT',
      object_key: objectKey,
      public_url: publicObjectUrl(config.storage.s3, objectKey),
    },
  });
});

export { router as uploadRouter };
