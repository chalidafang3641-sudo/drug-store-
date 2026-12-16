import { isHosted } from './api-runtime.js';
import { d1Binding, runtimeVar } from './platform.js';

const booleanColumns = new Set(['active', 'require_lot', 'is_default_receive', 'notification_enabled', 'telegram_enabled', 'line_enabled', 'notify_include_expired', 'display_be']);

function statement(sql, values) {
  const params = [];
  const bangkok = "date('now','+7 hours')";
  sql = sql.replace('s.expires_at > now()', "julianday(s.expires_at) > julianday('now')")
    .replaceAll("(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date", bangkok)
    .replace(/(CURRENT_DATE|date\('now','\+7 hours'\)) \+ (\$\d+)::int/g, "date($1,$2 || ' days')")
    .replace(/\((\$\d+)::date \+ INTERVAL '1 day'\)/g, "date($1,'+1 day')")
    .replace(/= ANY\((\$\d+)\)/g, 'IN (SELECT value FROM json_each($1))')
    .replace(/::(?:int|text|boolean|date)\b/g, '').replace(/\bnow\(\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/\$(\d+)/g, (_, n) => {
      let value = values[Number(n) - 1];
      if (value instanceof Date) value = value.toISOString();
      if (Array.isArray(value)) value = JSON.stringify(value);
      if (typeof value === 'boolean') value = Number(value);
      params.push(value ?? null);
      return '?';
    });
  return { sql, params };
}

function normalizeResult(result) {
  const rows = result.results || [];
  for (const row of rows) {
    for (const k of Object.keys(row)) if (booleanColumns.has(k) && row[k] != null) row[k] = Boolean(row[k]);
    if (typeof row.permissions === 'string') row.permissions = JSON.parse(row.permissions);
  }
  return { rows, rowCount: result.meta?.changes ?? 0 };
}

let local;
let localFile = '';

async function openLocalSqlite(testFile) {
  const sqliteMod = 'node:sqlite';
  const { DatabaseSync } = await import(/* @vite-ignore */ sqliteMod);
  if (localFile !== testFile) {
    local?.close();
    local = new DatabaseSync(testFile);
    localFile = testFile;
  }
  return local;
}

export const d1 = {
  async query(sql, values = []) {
    const stmt = statement(sql, values);
    let result;
    const binding = d1Binding();
    const testFile = !isHosted() ? runtimeVar('D1_TEST_FILE') : '';

    if (binding) {
      const prepared = binding.prepare(stmt.sql);
      result = stmt.params.length ? await prepared.bind(...stmt.params).all() : await prepared.all();
      if (!result?.success) throw new Error('D1 query failed');
    } else if (testFile) {
      const db = await openLocalSqlite(testFile);
      const results = db.prepare(stmt.sql).all(...stmt.params);
      result = { results, meta: { changes: db.prepare('SELECT changes() AS n').get().n } };
    } else {
      throw new Error('Missing Cloudflare D1 binding');
    }

    return normalizeResult(result);
  },

  async batch(queries = []) {
    if (!queries.length) return [];
    const statements = queries.map(([sql, values = []]) => statement(sql, values));
    const binding = d1Binding();
    const testFile = !isHosted() ? runtimeVar('D1_TEST_FILE') : '';

    if (binding && typeof binding.batch === 'function') {
      const prepared = statements.map((stmt) => {
        const p = binding.prepare(stmt.sql);
        return stmt.params.length ? p.bind(...stmt.params) : p;
      });
      const results = await binding.batch(prepared);
      return results.map((result) => {
        if (!result?.success) throw new Error('D1 batch query failed');
        return normalizeResult(result);
      });
    }

    if (binding) {
      const results = await Promise.all(
        statements.map(async (stmt) => {
          const p = binding.prepare(stmt.sql);
          const result = stmt.params.length ? await p.bind(...stmt.params).all() : await p.all();
          if (!result?.success) throw new Error('D1 query failed');
          return normalizeResult(result);
        })
      );
      return results;
    }

    if (testFile) {
      const db = await openLocalSqlite(testFile);
      return statements.map((stmt) => {
        const results = db.prepare(stmt.sql).all(...stmt.params);
        return normalizeResult({ results, meta: { changes: db.prepare('SELECT changes() AS n').get().n } });
      });
    }

    throw new Error('Missing Cloudflare D1 binding');
  },

  async connect() {
    return {
      query: this.query.bind(this),
      batch: this.batch.bind(this),
      release() {}
    };
  }
};
