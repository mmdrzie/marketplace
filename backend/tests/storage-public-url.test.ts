import { describe, it, expect } from 'vitest';
import { publicObjectUrl } from '../src/utils/storagePublicUrl.js';

describe('publicObjectUrl', () => {
  it('falls back to endpoint/bucket for plain S3 providers', () => {
    expect(
      publicObjectUrl({ endpoint: 'https://s3.example.com', bucket: 'media' }, 'a.jpg'),
    ).toBe('https://s3.example.com/media/a.jpg');
  });

  it('uses S3_PUBLIC_URL when the public path differs from the S3 API path', () => {
    expect(
      publicObjectUrl(
        {
          endpoint: 'https://ref.storage.supabase.co/storage/v1/s3',
          bucket: 'marketplace-images',
          publicBaseUrl: 'https://ref.supabase.co/storage/v1/object/public/marketplace-images/',
        },
        '1720000000-ab12cd34-car.jpg',
      ),
    ).toBe(
      'https://ref.supabase.co/storage/v1/object/public/marketplace-images/1720000000-ab12cd34-car.jpg',
    );
  });

  it('normalises trailing slashes on both sides', () => {
    expect(
      publicObjectUrl(
        { endpoint: 'https://s3.example.com/', bucket: 'media', publicBaseUrl: 'https://cdn.example.com/media/' },
        'x/y.webp',
      ),
    ).toBe('https://cdn.example.com/media/x/y.webp');
  });
});
