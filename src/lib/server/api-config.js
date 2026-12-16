import { pool } from './postgres.js';
import { fileUrl, logError, toIso } from './api-helpers.js';

export const READ_CONFIG_SQL = `SELECT c.*, l.code_id AS default_receive_location_code_id
     FROM app_config c
     LEFT JOIN locations l ON l.id = c.default_receive_location_id
     WHERE c.id = TRUE`;

export async function readConfig() {
  const { rows } = await pool.query(READ_CONFIG_SQL);
  return rows[0];
}

export function configOut(config, includeSecrets = true) {
  const out = {
    hospital_name: config.hospital_name,
    logo_file_id: config.logo_file_id,
    logo_url: config.logo_file_id ? fileUrl(config.logo_file_id) : '',
    folder_id: config.folder_id,
    expiry_thresholds: {
      critical: config.expiry_critical_days,
      high: config.expiry_high_days,
      medium: config.expiry_medium_days
    },
    default_receive_location_id: config.default_receive_location_code_id || '',
    notification: {
      enabled: config.notification_enabled,
      channel: config.notification_channel,
      telegram_enabled: config.telegram_enabled ?? config.notification_channel === 'telegram',
      line_enabled: config.line_enabled ?? config.notification_channel === 'line',
      notify_time: config.notify_time,
      expiry_days: config.notify_expiry_days ?? 30,
      include_expired: config.notify_include_expired ?? true,
      telegram_chat_id: config.telegram_chat_id,
      has_telegram: !!config.telegram_bot_token,
      has_line: !!config.line_token,
      has_telegram_token: !!config.telegram_bot_token,
      has_line_token: !!config.line_token
    },
    display_be: config.display_be,
    app_version: config.app_version,
    created_at: toIso(config.created_at),
    updated_at: toIso(config.updated_at)
  };
  if (includeSecrets) {
    out.notification.telegram_bot_token = config.telegram_bot_token;
    out.notification.line_token = config.line_token;
  }
  return out;
}

export function brandingFromConfig(config) {
  return {
    hospital_name: config.hospital_name,
    logo_url: config.logo_file_id ? fileUrl(config.logo_file_id) : '',
    app_name: 'The Watcher',
    app_version: config.app_version,
    thresholds: {
      critical: config.expiry_critical_days,
      high: config.expiry_high_days,
      medium: config.expiry_medium_days
    },
    display_be: config.display_be
  };
}

export async function apiBranding() {
  const config = await readConfig();
  return {
    status: 'success',
    branding: brandingFromConfig(config)
  };
}

export async function apiGetConfig() {
  return { status: 'success', config: configOut(await readConfig(), false) };
}

export async function apiSaveConfig(patch = {}) {
  const config = await readConfig();
  const hasLocationPatch = patch.default_receive_location_id !== undefined;
  const requestedLocationCode = hasLocationPatch ? String(patch.default_receive_location_id || '').trim() : '';
  let defaultReceiveLocationId = config.default_receive_location_id;

  if (hasLocationPatch) {
    if (requestedLocationCode) {
      const { rows } = await pool.query(
        'SELECT id FROM locations WHERE code_id = $1 AND active',
        [requestedLocationCode]
      );
      if (!rows[0]) {
        return { status: 'error', message: 'ไม่พบสถานที่รับเข้าเริ่มต้น' };
      }
      defaultReceiveLocationId = rows[0].id;
    } else {
      defaultReceiveLocationId = null;
    }
  }

  const next = {
    hospital_name: patch.hospital_name !== undefined ? String(patch.hospital_name).trim() : config.hospital_name,
    default_receive_location_id: defaultReceiveLocationId,
    display_be: patch.display_be !== undefined ? !!patch.display_be : config.display_be,
    critical: patch.expiry_thresholds ? Number(patch.expiry_thresholds.critical) : config.expiry_critical_days,
    high: patch.expiry_thresholds ? Number(patch.expiry_thresholds.high) : config.expiry_high_days,
    medium: patch.expiry_thresholds ? Number(patch.expiry_thresholds.medium) : config.expiry_medium_days
  };
  if (!next.hospital_name) {
    return { status: 'error', message: 'กรุณากรอกชื่อโรงพยาบาล' };
  }
  if (!(
    Number.isSafeInteger(next.critical) &&
    Number.isSafeInteger(next.high) &&
    Number.isSafeInteger(next.medium) &&
    next.critical > 0 &&
    next.high > next.critical &&
    next.medium > next.high
  )) {
    return { status: 'error', message: 'ช่วงเตือนต้องเป็นจำนวนเต็มเรียงจากน้อยไปมาก' };
  }
  try {
    await pool.query(
      `UPDATE app_config
       SET hospital_name = $1, default_receive_location_id = $2, display_be = $3,
           expiry_critical_days = $4, expiry_high_days = $5, expiry_medium_days = $6
       WHERE id = TRUE`,
      [next.hospital_name, next.default_receive_location_id, next.display_be, next.critical, next.high, next.medium]
    );
    if (hasLocationPatch) {
      if (requestedLocationCode) {
        await pool.query('INSERT INTO default_location_command(code) VALUES ($1)', [requestedLocationCode]);
      } else {
        await pool.query('UPDATE locations SET is_default_receive = FALSE WHERE active AND is_default_receive');
      }
    }
    return { status: 'success', message: 'บันทึกการตั้งค่าแล้ว', config: { hospital_name: next.hospital_name } };
  } catch (err) {
    await logError('saveConfig', err);
    return { status: 'error', message: 'บันทึกการตั้งค่าไม่สำเร็จ' };
  }
}
