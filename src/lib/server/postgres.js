import { isCloudflare, isVercel } from './api-runtime.js';
import { d1 } from './d1.js';
import { d1Binding, runtimeVar } from './platform.js';

function supabaseDirectConnectionString() {
  const direct = runtimeVar('SUPABASE_DIRECT_DATABASE_URL');
  if (direct) return direct;
  if (isVercel()) return '';

  const password = runtimeVar('SUPABASE_DB_PASSWORD');
  if (!password) return '';

  const host = runtimeVar('SUPABASE_DB_HOST') || 'db.qvbqoxfuqzzffryqkuva.supabase.co';
  const port = runtimeVar('SUPABASE_DB_PORT') || '5432';
  const database = runtimeVar('SUPABASE_DB_NAME') || 'postgres';
  const user = runtimeVar('SUPABASE_DB_USER') || 'postgres';
  const encodedPassword = encodeURIComponent(password);

  return `postgresql://${user}:${encodedPassword}@${host}:${port}/${database}`;
}

function resolveConnection() {
  const connectionCandidates = [
    ['DRUGSTORE_DATABASE_URL', runtimeVar('DRUGSTORE_DATABASE_URL')],
    ['supabase_direct', supabaseDirectConnectionString()],
    ['POSTGRES_DIRECT_URL', runtimeVar('POSTGRES_DIRECT_URL')],
    ['POSTGRES_PRISMA_URL', runtimeVar('POSTGRES_PRISMA_URL')],
    ['POSTGRES_URL', runtimeVar('POSTGRES_URL')],
    ['POSTGRES_URL_NON_POOLING', runtimeVar('POSTGRES_URL_NON_POOLING')],
    ['DATABASE_URL', runtimeVar('DATABASE_URL')],
    ['local_default', 'postgres://localhost:5432/the_watcher']
  ];
  const [source, rawConnectionString] = connectionCandidates.find(([, value]) => value) || connectionCandidates.at(-1);
  const url = new URL(rawConnectionString);

  url.searchParams.delete('sslmode');

  return { source, url };
}

let poolInstance;

async function getPool() {
  if (poolInstance) return poolInstance;

  const pgMod = 'pg';
  const { default: pg } = await import(/* @vite-ignore */ pgMod);
  const { Pool } = pg;
  const { url } = resolveConnection();
  const isLocalConnection = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const poolMax = Number(runtimeVar('PGPOOL_MAX') || (isLocalConnection ? 10 : 1));
  const remotePoolMaxUses = Number(runtimeVar('PGPOOL_MAX_USES') || 1);
  poolInstance = new Pool({
    connectionString: url.toString(),
    ssl: isLocalConnection ? false : { rejectUnauthorized: false },
    max: Number.isFinite(poolMax) && poolMax > 0 ? poolMax : 1,
    idleTimeoutMillis: isLocalConnection ? 10_000 : 1_000,
    connectionTimeoutMillis: 5_000,
    maxUses: isLocalConnection || !Number.isFinite(remotePoolMaxUses) ? Infinity : remotePoolMaxUses,
    allowExitOnIdle: !isLocalConnection
  });

  return poolInstance;
}

export function isD1() {
  return isCloudflare || Boolean(d1Binding()) || runtimeVar('DATABASE_DRIVER') === 'd1';
}

export const useD1 = isD1();

export const pool = {
  query(sql, values) {
    return isD1() ? d1.query(sql, values) : getPool().then((p) => p.query(sql, values));
  },
  async connect() {
    if (isD1()) {
      const query = this.query.bind(this);
      return { query, release() {} };
    }
    return (await getPool()).connect();
  },
  async end() {
    if (poolInstance) {
      const current = poolInstance;
      poolInstance = undefined;
      await current.end();
    }
  }
};
