import { DASHBOARD_CONFIG_SQL } from '$lib/server/api.js';
import { publicUser, SESSION_USER_SQL } from '$lib/server/api-auth.js';
import { brandingFromConfig, READ_CONFIG_SQL } from '$lib/server/api-config.js';
import { logError } from '$lib/server/api-helpers.js';
import { bindPlatform } from '$lib/server/platform.js';
import { pool } from '$lib/server/postgres.js';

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

function routeNeedsBranding(pathname) {
  if (pathname === '/logout' || pathname === '/dashboard/data') return false;
  if (pathname === '/api' || pathname.startsWith('/api/')) return false;
  if (pathname.startsWith('/settings/export') || pathname.startsWith('/settings/report') || pathname.startsWith('/settings/audit-report')) return false;
  return true;
}

export async function handle({ event, resolve }) {
  bindPlatform(event.platform);

  const pathname = event.url.pathname;
  const token = event.cookies.get('tw_token') || '';
  event.locals.token = token;
  event.locals.user = null;
  event.locals.branding = null;
  event.locals.dashboardConfig = null;

  const method = event.request?.method || 'GET';
  const isReadRequest = method === 'GET' || method === 'HEAD';
  const needsSession = Boolean(token) && pathname !== '/logout' && !pathname.startsWith('/api/images/');
  const needsBranding = isReadRequest && routeNeedsBranding(pathname);
  const needsDashboardConfig = pathname === '/dashboard/data' && needsSession;

  const batch = [];
  let sessionIdx = -1;
  let brandingIdx = -1;
  let dashCfgIdx = -1;

  if (needsSession) {
    sessionIdx = batch.length;
    batch.push([SESSION_USER_SQL, [token]]);
  }
  if (needsBranding) {
    brandingIdx = batch.length;
    batch.push([READ_CONFIG_SQL, []]);
  }
  if (needsDashboardConfig) {
    dashCfgIdx = batch.length;
    batch.push([DASHBOARD_CONFIG_SQL, []]);
  }

  if (batch.length) {
    const results = await pool.batch(batch);
    if (sessionIdx >= 0) {
      const row = results[sessionIdx].rows[0];
      if (row && row.active) {
        event.locals.user = publicUser(row);
      } else {
        event.cookies.delete('tw_token', { path: '/' });
        event.locals.token = '';
      }
    }
    if (brandingIdx >= 0 && results[brandingIdx].rows[0]) {
      event.locals.branding = brandingFromConfig(results[brandingIdx].rows[0]);
    }
    if (dashCfgIdx >= 0 && results[dashCfgIdx].rows[0]) {
      event.locals.dashboardConfig = results[dashCfgIdx].rows[0];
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
