import { Hono } from 'hono';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { verifyLocalUpload } from '../utils/localUploadToken.js';

const router = new Hono();
const UPLOAD_DIR = join(process.cwd(), 'uploads');

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.pdf': 'application/pdf',
};

function safeKey(raw: string): string | null {
  if (!/^[A-Za-z0-9._-]+$/.test(raw)) return null;
  if (raw.includes('..') || raw.startsWith('.')) return null;
  if (extname(raw).toLowerCase() === '') return null;
  return raw;
}

router.put('/:key', async (c) => {
  const key = safeKey(c.req.param('key'));
  if (!key || !verifyLocalUpload(key, c.req.query('token'))) {
    return c.json({ success: false, error: { message: 'Invalid upload token' } }, 403);
  }

  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0) {
    return c.json({ success: false, error: { message: 'Empty file' } }, 400);
  }
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(join(UPLOAD_DIR, key), Buffer.from(body));
  return c.json({ success: true, data: { key } });
});

router.get('/:key', async (c) => {
  const key = safeKey(c.req.param('key'));
  if (!key || !verifyLocalUpload(key, c.req.query('token'))) {
    return c.json({ success: false, error: { message: 'Not found' } }, 404);
  }

  try {
    const file = await readFile(join(UPLOAD_DIR, key));
    const contentType = CONTENT_TYPES[extname(key).toLowerCase()] || 'application/octet-stream';
    c.header('Content-Type', contentType);
    c.header('Cache-Control', 'public, max-age=31536000, immutable');
    return c.body(file);
  } catch {
    return c.json({ success: false, error: { message: 'Not found' } }, 404);
  }
});

export { router as localUploadRouter };
