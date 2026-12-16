import { handleApiPayload } from '$lib/server/api.js';
import { logError } from '$lib/server/api-helpers.js';
import { bindPlatform } from '$lib/server/platform.js';

function applySecurityHeaders(headers, event) {
  if (!headers.has('x-frame-options')) headers.set('x-frame-options', 'DENY');
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (!headers.has('permissions-policy')) headers.set('permissions-policy', 'camera=(self), microphone=(), geolocation=()');
  if (event.url.protocol === 'https:' && !headers.has('strict-transport-security')) {
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
  const contentType = headers.get('content-type') || '';
  if (
    event.locals.user &&
    (contentType.includes('text/html') || contentType.includes('application/json')) &&
    !headers.has('cache-control')
  ) {
    headers.set('cache-control', 'private, no-store');
  }
}

export async function handle({ event, resolve }) {
  bindPlatform(event.platform);

  const token = event.cookies.get('tw_token') || '';
  event.locals.token = token;
  event.locals.user = null;

  const skipSessionLookup = event.url.pathname === '/logout'
    || event.url.pathname.startsWith('/api/images/');

  if (token && !skipSessionLookup) {
    const result = await handleApiPayload({ action: 'me', token });
    if (result?.status === 'success') {
      event.locals.user = result.user;
    } else if (result?.code === 'AUTH') {
      event.cookies.delete('tw_token', { path: '/' });
      event.locals.token = '';
    }
  }

  const response = await resolve(event);
  try {
    applySecurityHeaders(response.headers, event);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers, event);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
}

export async function handleError({ error, event, status, message }) {
  if (status >= 500) {
    bindPlatform(event.platform);
    await logError(`sveltekit:${event.url.pathname}`, error);
    console.error('Unhandled SvelteKit error:', event.url.pathname, error instanceof Error ? error.name : 'unknown');
  }
  return {
    message: status >= 500 ? 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' : (message || 'ไม่พบหน้าที่ต้องการ')
  };
}
