import './api-runtime.js';
import { imageKv } from './platform.js';

const IMAGE_CONTENT_TYPE = /^image\/(png|jpeg|webp|svg\+xml)(;|$)/i;

function imageHeaders(contentType) {
  return {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'"
  };
}

// Serve uploaded images exclusively from the Cloudflare KV namespace (IMAGES_KV).
export async function serveBlobImage(pathname) {
  if (!/^drugstore-images\/(branding|drug-images)\/.+\.(png|jpe?g|webp|svg)$/i.test(pathname) ||
      /[\\%?#\u0000-\u001f]/.test(pathname) ||
      pathname.split('/').some((part) => part === '..' || part === '.')) {
    return new Response('Not found', { status: 404 });
  }

  const kv = imageKv();
  if (!kv) {
    return new Response('Image storage unavailable', { status: 503 });
  }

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
