import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../../generated/prisma/client';

export function createPrismaClient(databaseUrl: string, administrativeDdl = false): PrismaClient {
  let url: URL;
  try { url = new URL(databaseUrl); } catch { throw new Error('Invalid database configuration'); }
  if (url.protocol !== 'mysql:' || !url.hostname || !url.username || !url.password ||
    !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Invalid database configuration');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!['127.0.0.1', 'localhost', '::1', 'mysql', 'mysql-test'].includes(host)) {
    throw new Error('Remote database TLS is not configured');
  }
  const adapter = new PrismaMariaDb({
    host,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 5,
    connectTimeout: 5000,
    acquireTimeout: 5000,
    socketTimeout: 5000,
    timezone: 'Z',
    // MySQL 8.4 caching_sha2_password on the isolated local demonstration network.
    // Remote hosts are rejected above until verified TLS is configured explicitly.
    allowPublicKeyRetrieval: true,
  }, {
    // MySQL cannot prepare some administrative statements (GRANT/CREATE TRIGGER).
    // Only bootstrap and dedicated integration fixtures use the escaped text protocol.
    useTextProtocol: administrativeDdl,
  });
  return new PrismaClient({ adapter, log: [], errorFormat: 'minimal' });
}
