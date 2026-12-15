import cors from 'cors';
import express from 'express';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { serveBlobImage } from '../src/lib/server/blob-storage.js';
import { logError } from '../src/lib/server/api-helpers.js';
import { PORT, PUBLIC_BASE_URL, rootDir, uploadDir } from '../src/lib/server/api-runtime.js';
import { handleApiPayload } from '../src/lib/server/api.js';

// Local-only Express server. Production routes import ../src/lib/server/api.js directly.
export * from '../src/lib/server/api.js';

const app = express();
app.use(cors());
app.use(express.text({ type: '*/*', limit: '12mb' }));
app.use('/uploads', express.static(uploadDir));
app.use(express.static(rootDir));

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
  let payload = {};
  try {
    payload = typeof req.body === 'string' && req.body ? JSON.parse(req.body) : {};
    res.json(await handleApiPayload(payload));
  } catch (err) {
    await logError('api', err);
    res.json({ status: 'error', message: `เกิดข้อผิดพลาด: ${err.message || err}` });
  }
});

app.get('/api', async (req, res) => {
  try {
    res.json(await handleApiPayload(req.query));
  } catch (err) {
    await logError('api:get', err);
    res.json({ status: 'error', message: `เกิดข้อผิดพลาด: ${err.message || err}` });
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
