import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.JWT_SECRET || process.env.UPLOAD_SIGNING_SECRET || 'local-upload-dev-only';

export function signLocalUpload(key: string): string {
  return createHmac('sha256', secret).update(key).digest('hex');
}

export function verifyLocalUpload(key: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = signLocalUpload(key);
  const a = Buffer.from(expected);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
