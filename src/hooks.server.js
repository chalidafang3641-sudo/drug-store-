import { handleApiPayload } from '$lib/server/api.js';
import { logError } from '$lib/server/api-helpers.js';
import { bindPlatform } from '$lib/server/platform.js';

export async function handle({ event, resolve }) {
  bindPlatform(event.platform);

  const token = event.cookies.get('tw_token') || '';
  event.locals.token = token;
  event.locals.user = null;

  if (token) {
    const result = await handleApiPayload({ action: 'me', token }).catch(() => null);
    if (result?.status === 'success') {
      event.locals.user = result.user;
    } else {
      event.cookies.delete('tw_token', { path: '/' });
      event.locals.token = '';
    }
  }

  return resolve(event);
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
