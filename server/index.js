import 'dotenv/config';
import dotenv from 'dotenv';
import express from 'express';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { serveBlobImage } from '../src/lib/server/blob-storage.js';
import { logError } from '../src/lib/server/api-helpers.js';
import { PORT, PUBLIC_BASE_URL } from '../src/lib/server/api-runtime.js';
import { handleApiPayload } from '../src/lib/server/api.js';

dotenv.config({ path: '.env.local', override: true, quiet: true });

// Local-only Express server. Production routes import ../src/lib/server/api.js directly.
export * from '../src/lib/server/api.js';

const SAFE_GET_ACTIONS = new Set(['ping', 'branding']);
const BLOCKED_HTTP_ACTIONS = new Set(['login']);

const app = express();
app.use(express.text({ type: '*/*', limit: '8mb' }));

app.get('/api/images/*imagePath', async (req, res, next) => {
  try {
    const response = await serveBlobImage(req.params.imagePath.join('/'));
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (response.body) Readable.fromWeb(response.body).on('error', next).pipe(res);
    else res.end();
  } catch (error) {
    next(error);
  }
});

app.post('/api', async (req, res) => {
  try {
    const payload = typeof req.body === 'string' && req.body ? JSON.parse(req.body) : {};
    if (BLOCKED_HTTP_ACTIONS.has(String(payload?.action || ''))) {
      res.status(405).json({ status: 'error', message: 'กรุณาเข้าสู่ระบบผ่านหน้า /login' });
      return;
    }
    res.json(await handleApiPayload(payload));
  } catch (err) {
    await logError('api:local:post', err);
    res.status(500).json({ status: 'error', message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' });
  }
});

app.get('/api', async (req, res) => {
  if (!SAFE_GET_ACTIONS.has(String(req.query?.action || ''))) {
    res.status(405).set('Allow', 'POST').json({ status: 'error', message: 'คำสั่งนี้ต้องเรียกผ่าน POST' });
    return;
  }
  try {
    res.json(await handleApiPayload(req.query));
  } catch (err) {
    await logError('api:local:get', err);
    res.status(500).json({ status: 'error', message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' });
  }
});

if (isMainModule()) {
  app.listen(PORT, () => {
    console.log(`The Watcher API listening on ${PUBLIC_BASE_URL}`);
  });
}

function isMainModule() {
  return process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
}
