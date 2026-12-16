import { json } from '@sveltejs/kit';
import { runNotificationDispatch } from '$lib/server/api.js';
import { runtimeVar } from '$lib/server/platform.js';
import { safeEqual } from '$lib/server/secret-compare.js';

function readSecret(request) {
  const auth = request.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice('Bearer '.length);
  return request.headers.get('x-notify-secret') || '';
}

export async function POST({ request }) {
  const configuredSecret = runtimeVar('NOTIFY_RUN_SECRET');
  if (!configuredSecret) {
    return json({ status: 'error', message: 'ยังไม่ได้ตั้ง NOTIFY_RUN_SECRET' }, { status: 501 });
  }

  const providedSecret = readSecret(request);
  if (!providedSecret || !safeEqual(providedSecret, configuredSecret)) {
    return json({ status: 'error', message: 'ไม่ได้รับอนุญาต' }, { status: 401 });
  }

  const result = await runNotificationDispatch();
  return json(result, { status: result.status === 'success' ? 200 : 400 });
}

export async function GET() {
  return json({ status: 'error', message: 'ต้องเรียกผ่าน POST เท่านั้น' }, { status: 405, headers: { allow: 'POST' } });
}
