import './api-runtime.js';
import { imageBucket, imageKv, runtimeVar } from './platform.js';

const IMAGE_CONTENT_TYPE = /^image\/(png|jpeg|webp|svg\+xml)(;|$)/i;

function imageHeaders(contentType) {
  return {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'"
  };
}

// Only the application's formerly public image namespace can be served here.
export async function serveBlobImage(pathname) {
  if (!/^drugstore-images\/(branding|drug-images)\/.+\.(png|jpe?g|webp|svg)$/i.test(pathname) ||
      /[\\%?#\u0000-\u001f]/.test(pathname) ||
      pathname.split('/').some((part) => part === '..' || part === '.')) {
    return new Response('Not found', { status: 404 });
  }

  const kv = imageKv();
  if (kv) {
    try {
      const { value, metadata } = await kv.getWithMetadata(pathname, { type: 'stream' });
      if (!value) return new Response('Not found', { status: 404 });
      const contentType = metadata?.contentType || '';
      if (!IMAGE_CONTENT_TYPE.test(contentType)) {
        await value.cancel?.();
        return new Response('Not found', { status: 404 });
      }
      return new Response(value, { headers: imageHeaders(contentType) });
    } catch (error) {
      console.error('KV image read failed:', error instanceof Error ? error.name : 'Unknown error');
      return new Response('Image storage unavailable', { status: 502 });
    }
  }

  const r2 = imageBucket();
  if (r2) {
    try {
      const object = await r2.get(pathname);
      if (!object) return new Response('Not found', { status: 404 });
      const contentType = object.httpMetadata?.contentType || '';
      if (!IMAGE_CONTENT_TYPE.test(contentType)) {
        await object.body?.cancel?.();
        return new Response('Not found', { status: 404 });
      }
      return new Response(object.body, { headers: imageHeaders(contentType) });
    } catch (error) {
      console.error('R2 image read failed:', error instanceof Error ? error.name : 'Unknown error');
      return new Response('Image storage unavailable', { status: 502 });
    }
  }

  const token = runtimeVar('drugs_READ_WRITE_TOKEN') || runtimeVar('BLOB_READ_WRITE_TOKEN');
  if (!token) return new Response('Image storage unavailable', { status: 503 });
  try {
    const { get, BlobNotFoundError } = await import('@vercel/blob');
    try {
      const result = await get(pathname, { token, access: 'private' });
      if (!result || result.statusCode !== 200) return new Response('Not found', { status: 404 });
      if (!IMAGE_CONTENT_TYPE.test(result.blob.contentType)) {
        await result.stream.cancel();
        return new Response('Not found', { status: 404 });
      }
      return new Response(result.stream, { headers: imageHeaders(result.blob.contentType) });
    } catch (error) {
      if (error instanceof BlobNotFoundError) return new Response('Not found', { status: 404 });
      throw error;
    }
  } catch (error) {
    console.error('Blob image read failed:', error instanceof Error ? error.name : 'Unknown error');
    return new Response('Image storage unavailable', { status: 502 });
  }
}
