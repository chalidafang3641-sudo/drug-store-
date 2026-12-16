import { requirePermission } from '$lib/server/permissions.js';
import { handleApiPayload } from '$lib/server/api.js';

function csvCell(value) {
  if (value == null) return '""';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

function csvBody(columns = [], rows = []) {
  return [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

function safeAsciiFilename(name) {
  const cleaned = String(name || 'drug-store-export.csv')
    .replace(/\.xlsx$/i, '.csv')
    .replace(/[^A-Za-z0-9._-]/g, '_');
  return cleaned || 'drug-store-export.csv';
}

export async function GET({ locals, url }) {
  requirePermission(locals, ['view']);

  const kind = url.searchParams.get('kind') || 'receive';
  const result = await handleApiPayload({
    action: 'exportData',
    token: locals.token,
    kind,
    from: kind === 'stock' ? '' : url.searchParams.get('from') || '',
    to: kind === 'stock' ? '' : url.searchParams.get('to') || ''
  }, { user: locals.user });

  if (result.status !== 'success') {
    return new Response(result.message || 'Export failed', {
      status: 400,
      headers: { 'cache-control': 'private, no-store' }
    });
  }

  const filename = safeAsciiFilename(result.filename);
  return new Response(`\uFEFF${csvBody(result.columns || [], result.rows || [])}`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store'
    }
  });
}
