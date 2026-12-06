/**
 * Public URL of an uploaded object.
 *
 * `S3_PUBLIC_URL` exists because the S3 endpoint and the public object path are
 * different on Supabase Storage: the API is `/storage/v1/s3`, while files are
 * served from `/storage/v1/object/public/<bucket>`. Other providers (MinIO,
 * Arvan, R2) simply expose `<endpoint>/<bucket>`.
 */
export type ObjectLocation = {
  endpoint: string;
  bucket: string;
  publicBaseUrl?: string;
};

export function publicObjectUrl(location: ObjectLocation, objectKey: string): string {
  const fallback = `${location.endpoint.replace(/\/+$/, '')}/${location.bucket}`;
  const base = (location.publicBaseUrl || fallback).replace(/\/+$/, '');
  return `${base}/${objectKey}`;
}
