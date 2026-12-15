import { runtimeVar } from './platform.js';

export const isCloudflare = globalThis.navigator?.userAgent === 'Cloudflare-Workers';

export function isVercel() {
  const env = globalThis.process?.env;
  return Boolean(env && (env.VERCEL === '1' || env.VERCEL_ENV));
}

// Hosted runtimes have no writable project directory and receive env from the platform.
export function isHosted() {
  return isCloudflare || isVercel();
}

export const PORT = Number(runtimeVar('PORT') || 3000);
export const PUBLIC_BASE_URL = (runtimeVar('PUBLIC_BASE_URL') || `http://localhost:${PORT}`).replace(/\/$/, '');
export const SESSION_HOURS = 8;

export function publicBaseUrl() {
  return (runtimeVar('PUBLIC_BASE_URL') || `http://localhost:${PORT}`).replace(/\/$/, '');
}
