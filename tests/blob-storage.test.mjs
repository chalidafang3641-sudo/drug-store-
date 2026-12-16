import test from 'node:test';
import assert from 'node:assert/strict';
import { serveBlobImage } from '../src/lib/server/blob-storage.js';
import { fileUrl, saveUpload } from '../src/lib/server/api-helpers.js';
import { resetPlatform } from '../src/lib/server/platform.js';

test('image URLs preserve Blob routes and legacy absolute URLs', () => {
  const image = '/api/images/drugstore-images/branding/logo/example.png';
  assert.equal(fileUrl(image), image);
  assert.equal(fileUrl('https://example.com/legacy.jpg'), 'https://example.com/legacy.jpg');
  assert.equal(fileUrl(''), '');
});

test('private store proxy rejects unrelated objects, traversal and non-images', async () => {
  for (const pathname of [
    'secrets/example.png', 'drugstore-images/branding/../secret.png',
    'drugstore-images/branding/%2e%2e/secret.png',
    'drugstore-images/branding/file.html', 'https://example.com/image.png',
    'drugstore-images/branding/file.png?token=value'
  ]) {
    assert.equal((await serveBlobImage(pathname)).status, 404, pathname);
  }
});

test('missing IMAGES_KV binding fails closed without disk or third-party fallback', async () => {
  resetPlatform();
  await assert.rejects(saveUpload('aGVsbG8=', 'image.png'), /IMAGES_KV/);
  assert.equal((await serveBlobImage('drugstore-images/branding/image.png')).status, 503);
});

test('saveUpload rejects unsupported extensions and oversized payloads', async () => {
  resetPlatform();
  await assert.rejects(saveUpload('aGVsbG8=', 'payload.exe'), /รองรับเฉพาะไฟล์รูปภาพ/);
  await assert.rejects(saveUpload('data:text/html;base64,PGgxPg==', 'x.png'), /รองรับเฉพาะไฟล์รูปภาพ/);
  const tooLarge = Buffer.alloc(5 * 1024 * 1024 + 1, 1).toString('base64');
  await assert.rejects(saveUpload(`data:image/png;base64,${tooLarge}`, 'big.png'), /5MB/);
});
