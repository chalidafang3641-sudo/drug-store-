import { json, redirect } from '@sveltejs/kit';
import { handleApiPayload } from '$lib/server/api.js';

export async function POST({ cookies }) {
  const token = cookies.get('tw_token');
  if (token) {
    await handleApiPayload({ action: 'logout', token }).catch(() => null);
  }
  cookies.delete('tw_token', { path: '/' });
  redirect(303, '/login');
}

export async function GET() {
  return json({ status: 'error', message: 'ต้องออกจากระบบผ่าน POST เท่านั้น' }, { status: 405, headers: { allow: 'POST' } });
}
