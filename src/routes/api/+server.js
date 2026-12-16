import { json } from '@sveltejs/kit';
import { handleApiPayload } from '$lib/server/api.js';

const SAFE_GET_ACTIONS = new Set(['ping', 'branding']);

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
    return json(await handleApiPayload(await parsePayload(request)));
  } catch (err) {
    return json({ status: 'error', message: `เกิดข้อผิดพลาด: ${err.message || err}` });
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
    return json({ status: 'error', message: `เกิดข้อผิดพลาด: ${err.message || err}` });
  }
}
