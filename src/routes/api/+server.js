import { json } from '@sveltejs/kit';
import { handleApiPayload } from '$lib/server/api.js';
import { logError } from '$lib/server/api-helpers.js';

const SAFE_GET_ACTIONS = new Set(['ping', 'branding']);
const BLOCKED_HTTP_ACTIONS = new Set(['login']);

async function parsePayload(request) {
  const text = await request.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

export async function POST({ request }) {
  try {
    const payload = await parsePayload(request);
    if (BLOCKED_HTTP_ACTIONS.has(String(payload?.action || ''))) {
      return json({ status: 'error', message: 'กรุณาเข้าสู่ระบบผ่านหน้า /login' }, { status: 405 });
    }
    return json(await handleApiPayload(payload));
  } catch (err) {
    await logError('api:post', err);
    return json({ status: 'error', message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' }, { status: 500 });
  }
}

export async function GET({ url }) {
  const params = Object.fromEntries(url.searchParams);
  if (!SAFE_GET_ACTIONS.has(String(params.action || ''))) {
    return json({ status: 'error', message: 'คำสั่งนี้ต้องเรียกผ่าน POST' }, { status: 405, headers: { allow: 'POST' } });
  }
  try {
    return json(await handleApiPayload(params));
  } catch (err) {
    await logError('api:get', err);
    return json({ status: 'error', message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' }, { status: 500 });
  }
}
