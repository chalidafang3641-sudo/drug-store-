import test from 'node:test';
import assert from 'node:assert/strict';
import { bindPlatform, resetPlatform, runtimeVar } from '../src/lib/server/platform.js';
import { isD1, pool } from '../src/lib/server/postgres.js';
import { serveBlobImage } from '../src/lib/server/blob-storage.js';
import { saveUpload } from '../src/lib/server/api-helpers.js';

function createMockD1(handler) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async all() {
              calls.push({ sql, params });
              return handler(sql, params);
            }
          };
        },
        async all() {
          calls.push({ sql, params: [] });
          return handler(sql, []);
        }
      };
    }
  };
}

function createMockR2() {
  const store = new Map();
  return {
    store,
    async put(key, value, options = {}) {
      store.set(key, {
        bytes: new Uint8Array(value),
        httpMetadata: options.httpMetadata || {}
      });
    },
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        body: new Blob([entry.bytes]).stream(),
        httpMetadata: entry.httpMetadata
      };
    }
  };
}

test('Cloudflare D1 binding executes queries directly with boolean and JSON coercion', async () => {
  try {
    const db = createMockD1((sql, params) => {
      if (sql.includes('FROM app_users')) {
        return {
          success: true,
          results: [{ id: 1, username: params[0], active: 1, permissions: '["receive","view"]' }],
          meta: { changes: 0 }
        };
      }
      return { success: true, results: [], meta: { changes: 1 } };
    });
    bindPlatform({ env: { DB: db, NOTIFY_CONTROL_KEY: 'secret-from-cf' } });

    assert.equal(isD1(), true);
    assert.equal(runtimeVar('NOTIFY_CONTROL_KEY'), 'secret-from-cf');

    const { rows } = await pool.query('SELECT * FROM app_users WHERE username = $1 AND active = $2', ['tester', true]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].active, true);
    assert.deepEqual(rows[0].permissions, ['receive', 'view']);
    assert.deepEqual(db.calls[0].params, ['tester', 1]);

    const { rowCount } = await pool.query('UPDATE drugs SET active = FALSE WHERE id = 1');
    assert.equal(rowCount, 1);
    assert.deepEqual(db.calls[1].params, []);
  } finally {
    resetPlatform();
  }
});

test('Cloudflare R2 binding uploads and serves images with the same /api/images/ namespace', async () => {
  try {
    const r2 = createMockR2();
    bindPlatform({ env: { IMAGES: r2 } });

    const payload = Buffer.from('fake-png-bytes').toString('base64');
    const saved = await saveUpload(`data:image/png;base64,${payload}`, 'logo.png', 'logo');
    assert.match(saved.id, /^\/api\/images\/drugstore-images\/branding\/logo\/logo_.*\.png$/);

    const pathname = saved.id.slice('/api/images/'.length);
    const res = await serveBlobImage(pathname);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await res.text(), 'fake-png-bytes');

    assert.equal((await serveBlobImage('drugstore-images/branding/missing.png')).status, 404);

    await r2.put('drugstore-images/branding/bad.png', Buffer.from('<script>'), {
      httpMetadata: { contentType: 'text/html' }
    });
    assert.equal((await serveBlobImage('drugstore-images/branding/bad.png')).status, 404);
  } finally {
    resetPlatform();
  }
});

test('Cloudflare KV binding uploads and serves images with the same /api/images/ namespace', async () => {
  const store = new Map();
  const kv = {
    async put(key, value, options = {}) {
      store.set(key, { bytes: new Uint8Array(value), metadata: options.metadata || {} });
    },
    async getWithMetadata(key) {
      const entry = store.get(key);
      if (!entry) return { value: null, metadata: null };
      return { value: new Blob([entry.bytes]).stream(), metadata: entry.metadata };
    }
  };
  try {
    bindPlatform({ env: { IMAGES_KV: kv } });

    const payload = Buffer.from('fake-webp-bytes').toString('base64');
    const saved = await saveUpload(`data:image/webp;base64,${payload}`, 'logo.webp', 'logo');
    assert.match(saved.id, /^\/api\/images\/drugstore-images\/branding\/logo\/logo_.*\.webp$/);

    const pathname = saved.id.slice('/api/images/'.length);
    const res = await serveBlobImage(pathname);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    assert.equal(await res.text(), 'fake-webp-bytes');

    assert.equal((await serveBlobImage('drugstore-images/branding/missing.webp')).status, 404);

    await kv.put('drugstore-images/branding/bad.webp', Buffer.from('<svg>'), {
      metadata: { contentType: 'text/html' }
    });
    assert.equal((await serveBlobImage('drugstore-images/branding/bad.webp')).status, 404);
  } finally {
    resetPlatform();
  }
});
