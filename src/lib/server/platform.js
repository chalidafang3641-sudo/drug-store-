// Cloudflare bindings and env arrive per request on event.platform.env.
// Bindings are consistent across requests in an isolate.
let envRef = null;

export function bindPlatform(platform) {
  if (platform?.env) {
    envRef = platform.env;
  }
}

export function d1Binding() {
  return envRef?.DB || null;
}

export function imageKv() {
  return envRef?.IMAGES_KV || null;
}

export function imageBucket() {
  return envRef?.IMAGES || null;
}

export function notifySchedulerService() {
  return envRef?.NOTIFY_SCHEDULER || null;
}

export function runtimeVar(name) {
  const fromPlatform = envRef?.[name];
  if (fromPlatform !== undefined && fromPlatform !== null && fromPlatform !== '') {
    return String(fromPlatform);
  }
  const fromProcess = globalThis.process?.env?.[name];
  if (fromProcess !== undefined && fromProcess !== null && fromProcess !== '') {
    return String(fromProcess);
  }
  return '';
}

// Test helper.
export function resetPlatform() {
  envRef = null;
}
