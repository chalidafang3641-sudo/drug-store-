import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { createServer } from 'vite';

test('P0/P1 security, D1 stability, Bangkok export timezone, and session pruning', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sec-stab-'));
  process.env.DATABASE_DRIVER = 'd1';
  process.env.D1_TEST_FILE = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(process.env.D1_TEST_FILE);
  const hash = await bcrypt.hash('pass1234', 4);

  db.exec(`
    CREATE TABLE app_config (
      id INTEGER PRIMARY KEY,
      hospital_name TEXT NOT NULL,
      logo_file_id TEXT DEFAULT '' NOT NULL,
      folder_id TEXT DEFAULT '' NOT NULL,
      expiry_critical_days INTEGER DEFAULT 35 NOT NULL,
      expiry_high_days INTEGER DEFAULT 60 NOT NULL,
      expiry_medium_days INTEGER DEFAULT 120 NOT NULL,
      default_receive_location_id INTEGER,
      notification_enabled INTEGER DEFAULT 1 NOT NULL,
      notification_channel TEXT DEFAULT 'telegram' NOT NULL,
      telegram_enabled INTEGER DEFAULT 1 NOT NULL,
      line_enabled INTEGER DEFAULT 1 NOT NULL,
      notify_time TEXT DEFAULT '08:00' NOT NULL,
      notify_expiry_days INTEGER DEFAULT 30 NOT NULL,
      notify_include_expired INTEGER DEFAULT 1 NOT NULL,
      telegram_bot_token TEXT DEFAULT '' NOT NULL,
      telegram_chat_id TEXT DEFAULT '' NOT NULL,
      line_token TEXT DEFAULT '' NOT NULL,
      display_be INTEGER DEFAULT 1 NOT NULL,
      app_version TEXT DEFAULT '1.0' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE TABLE app_users (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('usr_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      permissions TEXT NOT NULL,
      active INTEGER DEFAULT 1 NOT NULL,
      last_login TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE UNIQUE INDEX app_users_username_lower_unique ON app_users (lower(username));
    CREATE TABLE sessions (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('sess_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE locations (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('loc_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      name TEXT NOT NULL,
      icon TEXT DEFAULT 'box' NOT NULL,
      color TEXT DEFAULT '#16A34A' NOT NULL,
      is_default_receive INTEGER DEFAULT 0 NOT NULL,
      sort_order INTEGER DEFAULT 0 NOT NULL,
      active INTEGER DEFAULT 1 NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE TABLE drugs (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('drug_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      name TEXT NOT NULL,
      code TEXT DEFAULT '' NOT NULL,
      unit TEXT DEFAULT '' NOT NULL,
      require_lot INTEGER DEFAULT 0 NOT NULL,
      default_location_id INTEGER,
      image_file_id TEXT DEFAULT '' NOT NULL,
      min_qty INTEGER DEFAULT 0 NOT NULL CHECK (min_qty >= 0),
      active INTEGER DEFAULT 1 NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE TABLE items (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('item_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      drug_id INTEGER NOT NULL,
      location_id INTEGER NOT NULL,
      lot_no TEXT DEFAULT '' NOT NULL,
      expiry_date TEXT NOT NULL,
      qty INTEGER DEFAULT 0 NOT NULL,
      status TEXT DEFAULT 'active' NOT NULL,
      received_by TEXT DEFAULT '' NOT NULL,
      received_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      note TEXT DEFAULT '' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      closed_at TEXT,
      closed_reason TEXT DEFAULT '' NOT NULL,
      last_transaction_id INTEGER
    );
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('tx_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      type TEXT NOT NULL,
      item_id INTEGER,
      drug_id INTEGER,
      from_location_id INTEGER,
      to_location_id INTEGER,
      qty INTEGER NOT NULL,
      lot_no TEXT DEFAULT '' NOT NULL,
      expiry_date TEXT,
      reason TEXT DEFAULT '' NOT NULL,
      note TEXT DEFAULT '' NOT NULL,
      by_username TEXT DEFAULT '' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE TABLE errors (
      id INTEGER PRIMARY KEY,
      code_id TEXT DEFAULT ('err_' || lower(hex(randomblob(16)))) NOT NULL UNIQUE,
      where_name TEXT NOT NULL,
      message TEXT NOT NULL,
      stack TEXT DEFAULT '' NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    INSERT INTO app_config (id, hospital_name, telegram_bot_token, telegram_chat_id, line_token)
      VALUES (1, 'Test Hospital', 'super-secret-tg', '-100123', 'super-secret-line');
    INSERT INTO app_users (id, code_id, username, password_hash, role, name, permissions, active) VALUES
      (1, 'usr_admin', 'admin', '${hash}', 'admin', 'Admin', '["*"]', 1),
      (2, 'usr_bua', 'bua', '${hash}', 'pharmacist', 'Bua', '["receive","view"]', 1);
    INSERT INTO sessions (id, code_id, user_id, expires_at) VALUES
      (1, 'sess_legacy_expired', 1, '2026-06-20 01:21:25.323+00'),
      (2, 'sess_iso_expired', 1, '2026-06-21T00:00:00.000Z'),
      (3, 'tok_admin', 1, '2099-01-01T00:00:00.000Z');
    INSERT INTO locations (id, code_id, name, is_default_receive, sort_order, active) VALUES
      (1, 'loc_1', 'Main Stock', 1, 1, 1);
    INSERT INTO drugs (id, code_id, name, unit, active) VALUES
      (1, 'drug_1', 'Paracetamol', 'tab', 1);
    -- 2026-12-15 20:15:00 UTC == 2026-12-16 03:15 Bangkok time!
    INSERT INTO transactions (id, type, drug_id, to_location_id, qty, lot_no, expiry_date, by_username, created_at) VALUES
      (1, 'receive', 1, 1, 10, 'L1', '2028-01-01', 'admin', '2026-12-15 20:15:00');
  `);
  db.exec(readFileSync(new URL('../db/d1/stock-commands.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../db/d1/dashboard-revision.sql', import.meta.url), 'utf8'));

  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { handleApiPayload } = await vite.ssrLoadModule('/src/lib/server/api.js');
    const { toIso } = await vite.ssrLoadModule('/src/lib/server/api-helpers.js');
    const { GET: apiGet } = await vite.ssrLoadModule('/src/routes/api/+server.js');
    const { actions: settingsActions } = await vite.ssrLoadModule('/src/routes/settings/+page.server.js');

    // 1. P0: apiGetNotifyConfig redacts secret tokens while preserving has_* flags
    const notifyCfg = await handleApiPayload({ action: 'getNotifyConfig', token: 'tok_admin' });
    assert.equal(notifyCfg.status, 'success');
    assert.equal(notifyCfg.notification.has_telegram_token, true);
    assert.equal(notifyCfg.notification.has_line_token, true);
    assert.equal(notifyCfg.notification.telegram_bot_token, undefined);
    assert.equal(notifyCfg.notification.line_token, undefined);

    // 2. P0: GET /api rejects login & mutations with 405, allows ping & branding
    const badGet = await apiGet({ url: new URL('http://localhost/api?action=login&username=admin&password=x') });
    assert.equal(badGet.status, 405);
    const okPing = await apiGet({ url: new URL('http://localhost/api?action=ping') });
    assert.equal(okPing.status, 200);

    // 3. P0: Open redirect blocked in settings actions
    const form = new FormData();
    form.set('name', 'Test Loc');
    form.set('redirect_to', 'https://evil.example/steal');
    await assert.rejects(
      () => settingsActions.saveLocation({
        request: new Request('http://localhost/settings?/saveLocation', { method: 'POST', body: form }),
        locals: { user: { permissions: ['*'] }, token: 'tok_admin' }
      }),
      (err) => err?.status === 303 && err?.location.startsWith('/settings?tab=locations')
    );

    // 4. P1: Duplicate username (case-insensitive) returns clean error, NOT 500
    const dupCreate = await handleApiPayload({
      action: 'saveUser', token: 'tok_admin',
      user: { username: 'BUA', password: 'password123', role: 'staff' }
    });
    assert.equal(dupCreate.status, 'error');
    assert.equal(dupCreate.message, 'ชื่อผู้ใช้นี้มีอยู่แล้ว');

    const dupEdit = await handleApiPayload({
      action: 'saveUser', token: 'tok_admin',
      user: { id: 'usr_admin', username: 'Bua', role: 'admin' }
    });
    assert.equal(dupEdit.status, 'error');
    assert.equal(dupEdit.message, 'ชื่อผู้ใช้นี้มีอยู่แล้ว');

    // 5. P1: Invalid min_qty and invalid default location return clean errors, NOT 500
    const badMinQty = await handleApiPayload({
      action: 'saveDrug', token: 'tok_admin',
      drug: { name: 'Bad Drug', min_qty: -5 }
    });
    assert.equal(badMinQty.status, 'error');

    const badDefaultLoc = await handleApiPayload({
      action: 'setDefaultReceive', token: 'tok_admin',
      id: 'loc_does_not_exist'
    });
    assert.equal(badDefaultLoc.status, 'error');
    assert.equal(badDefaultLoc.message, 'ไม่พบสถานที่');

    // 6. P1: toIso normalizes D1 and legacy Postgres +00 strings to UTC ISO
    assert.equal(toIso('2026-12-15 08:28:31'), '2026-12-15T08:28:31Z');
    assert.equal(toIso('2026-11-08 05:19:57.93916+00'), '2026-11-08T05:19:57.93916Z');

    // 7. P1: Bangkok date range & time formatting in exportData (03:15 Bangkok == previous day 20:15 UTC)
    const exported = await handleApiPayload({
      action: 'exportData', token: 'tok_admin',
      kind: 'receive', from: '2026-12-16', to: '2026-12-16'
    });
    assert.equal(exported.status, 'success');
    assert.equal(exported.count, 1);
    assert.equal(exported.rows[0][1], '03:15');

    // 8. P1: Case-insensitive login + automatic expired session pruning
    const loginRes = await handleApiPayload({ action: 'login', username: 'ADMIN', password: 'pass1234' });
    assert.equal(loginRes.status, 'success');
    const remainingSessions = db.prepare('SELECT code_id FROM sessions').all().map((r) => r.code_id);
    assert.equal(remainingSessions.includes('sess_legacy_expired'), false);
    assert.equal(remainingSessions.includes('sess_iso_expired'), false);
    assert.equal(remainingSessions.includes('tok_admin'), true);
    assert.equal(remainingSessions.includes(loginRes.token), true);
  } finally {
    db.close();
    await vite.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
