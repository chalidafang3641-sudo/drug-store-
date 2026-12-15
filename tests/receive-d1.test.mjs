import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'vite';

test('D1 receive validates required lot without 500 and handles normal receive flows', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'receive-d1-'));
  process.env.DATABASE_DRIVER = 'd1';
  process.env.D1_TEST_FILE = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(process.env.D1_TEST_FILE);

  db.exec(`
    CREATE TABLE app_users (
      id INTEGER PRIMARY KEY,
      code_id TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      permissions TEXT NOT NULL,
      active INTEGER DEFAULT 1 NOT NULL
    );
    CREATE TABLE sessions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      code_id TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE locations (
      id INTEGER PRIMARY KEY,
      code_id TEXT NOT NULL UNIQUE,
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
      code_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      code TEXT DEFAULT '' NOT NULL,
      unit TEXT DEFAULT '' NOT NULL,
      require_lot INTEGER DEFAULT 0 NOT NULL,
      default_location_id INTEGER,
      image_file_id TEXT DEFAULT '' NOT NULL,
      min_qty INTEGER DEFAULT 0 NOT NULL,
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
    CREATE UNIQUE INDEX items_active_lot_unique ON items (drug_id, location_id, lot_no, expiry_date) WHERE (status = 'active');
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
    INSERT INTO app_users VALUES (1, 'usr_1', 'chalidag7', 'admin', 'Admin', '["*"]', 1);
    INSERT INTO sessions VALUES (1, 1, 'tok_1', '2099-01-01T00:00:00.000Z');
    INSERT INTO locations (id, code_id, name, is_default_receive, active) VALUES
      (1, 'loc_active', 'STEMI box ER', 1, 1),
      (2, 'loc_inactive', 'Old Box', 0, 0);
    INSERT INTO drugs (id, code_id, name, unit, require_lot, active) VALUES
      (1, 'drug_req_lot', 'Dopamine inj. 250mg/10ml', 'amp', 1, 1),
      (2, 'drug_no_lot', 'Atropine inj. 0.6mg/amp.', 'amp', 0, 1),
      (3, 'drug_inactive', 'Removed Drug', 'amp', 0, 0);
  `);
  db.exec(readFileSync(new URL('../db/d1/stock-commands.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../db/d1/dashboard-revision.sql', import.meta.url), 'utf8'));

  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { actions } = await vite.ssrLoadModule('/src/routes/receive/+page.server.js');
    const { handleApiPayload } = await vite.ssrLoadModule('/src/lib/server/api.js');
    const locals = { user: { username: 'chalidag7', permissions: ['*'] }, token: 'tok_1' };

    const postReceive = async (fields) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
      return actions.default({
        request: new Request('http://localhost/receive', { method: 'POST', body: form }),
        locals
      });
    };

    // 1. New drug with require_lot=1 and empty lot returns 400 validation failure, NOT 500
    const missingLot = await postReceive({
      drug_id: 'drug_req_lot',
      location_id: 'loc_active',
      lot_no: '   ',
      expiry_date: '2028-06-30',
      qty: 2
    });
    assert.equal(missingLot.status, 400);
    assert.equal(missingLot.data.message, 'ยานี้ต้องระบุ Lot No.');
    assert.equal(missingLot.data.values.drug_id, 'drug_req_lot');

    // 2. Inactive drug returns clean 400
    const badDrug = await postReceive({
      drug_id: 'drug_inactive',
      location_id: 'loc_active',
      lot_no: '',
      expiry_date: '2028-06-30',
      qty: 1
    });
    assert.equal(badDrug.status, 400);
    assert.equal(badDrug.data.message, 'ไม่พบรายการยา');

    // 3. Inactive location returns clean 400
    const badLoc = await postReceive({
      drug_id: 'drug_no_lot',
      location_id: 'loc_inactive',
      lot_no: '',
      expiry_date: '2028-06-30',
      qty: 1
    });
    assert.equal(badLoc.status, 400);
    assert.equal(badLoc.data.message, 'ไม่พบสถานที่เก็บ');

    // 4. New drug with require_lot=1 and valid lot succeeds (redirects 303)
    await assert.rejects(
      () => postReceive({
        drug_id: 'drug_req_lot',
        location_id: 'loc_active',
        lot_no: 'LOT-2026A',
        expiry_date: '2028-06-30',
        qty: 2
      }),
      (err) => err?.status === 303 && err?.location === '/receive?message=' + encodeURIComponent('รับเข้าแล้ว')
    );

    // 5. Duplicate active lot merges cleanly
    const merged = await handleApiPayload({
      action: 'receiveItem',
      token: 'tok_1',
      drug_id: 'drug_req_lot',
      location_id: 'loc_active',
      lot_no: 'LOT-2026A',
      expiry_date: '2028-06-30',
      qty: 3
    });
    assert.equal(merged.status, 'success');
    assert.equal(merged.merged, true);
    assert.equal(merged.message, 'รับเข้าแล้ว (รวมกับ Lot เดิม)');
    assert.equal(merged.item.qty, 5);

    // 6. Existing drug with require_lot=0 and empty lot succeeds
    const noLot = await handleApiPayload({
      action: 'receiveItem',
      token: 'tok_1',
      drug_id: 'drug_no_lot',
      location_id: 'loc_active',
      lot_no: '',
      expiry_date: '2028-07-01',
      qty: 4
    });
    assert.equal(noLot.status, 'success');
    assert.equal(noLot.merged, false);
    assert.equal(noLot.item.qty, 4);
  } finally {
    db.close();
    await vite.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
