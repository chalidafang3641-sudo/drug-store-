import { requirePermission } from '$lib/server/permissions.js';
import { apiGetDashboard, handleApiPayload } from '$lib/server/api.js';

export async function GET({ locals, url, request }) {
  requirePermission(locals, ['view']);
  const query = url.searchParams;
  const selected = query.get('filter');
  const filter = ['crit', 'high', 'med'].includes(selected) ? selected : 'all';
  const q = (query.get('q') || '').trim();
  const [dashboard, search] = await Promise.all([
    apiGetDashboard(
      { filter, size: query.get('size'), page: query.get('page') || 1 },
      request.headers.get('x-dashboard-version'),
      locals.dashboardConfig
    ),
    q ? handleApiPayload({ action: 'searchItems', token: locals.token, q }, { user: locals.user }) : Promise.resolve(null)
  ]);
  return Response.json({ ...dashboard, filter, q, searchResults: search?.data || [] }, {
    headers: { 'cache-control': 'private, no-store' }
  });
}
