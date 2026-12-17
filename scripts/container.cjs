const fs = require('node:fs');
const { spawn } = require('node:child_process');

function readSecrets(filename, keys) {
  const result = JSON.parse(fs.readFileSync(filename, 'utf8'));
  for (const key of keys) {
    if (typeof result[key] !== 'string' || !/^[a-f0-9]{64}$/.test(result[key])) throw new Error('Invalid secret configuration');
  }
  return result;
}

function databaseUrl(user, password) {
  const host = process.env.DB_HOST || 'mysql';
  const database = process.env.DB_NAME || 'lexvita';
  if (!['mysql', 'mysql-test'].includes(host) || !['lexvita', 'lexvita_test'].includes(database)) {
    throw new Error('Invalid database target');
  }
  return `mysql://${user}:${password}@${host}:3306/${database}`;
}

function execute(args, env, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, stdio: capture ? 'ignore' : 'inherit' });
    const interrupt = (signal) => { child.kill(signal); };
    const stop = () => { interrupt('SIGTERM'); };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    child.once('error', reject);
    child.once('exit', (code) => {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
      if (code === 0) resolve(); else reject(new Error('Child process failed'));
    });
  });
}

async function initialize() {
  const secrets = readSecrets('/run/initialize/database.json', ['root', 'migration', 'runtime']);
  const migrationUrl = databaseUrl('lexvita_migrate', secrets.migration);
  await execute(['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    ...process.env, MIGRATION_DATABASE_URL: migrationUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1',
  }, true);
  const { createPrismaClient } = require('../dist/infrastructure/database/prisma-client.js');
  const { seedDatabase } = require('../dist/infrastructure/database/seed.js');
  const { Prisma } = require('../dist/generated/prisma/client.js');
  const migration = createPrismaClient(migrationUrl);
  try { await seedDatabase(migration); } finally { await migration.$disconnect(); }

  const admin = createPrismaClient(databaseUrl('root', secrets.root), true);
  try {
    await admin.$executeRaw`CREATE USER IF NOT EXISTS 'lexvita_runtime'@'%' IDENTIFIED BY ${secrets.runtime}`;
    await admin.$executeRaw`ALTER USER 'lexvita_runtime'@'%' IDENTIFIED BY ${secrets.runtime}`;
    await admin.$executeRaw`REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'lexvita_runtime'@'%'`;
    // Identifier interpolation below uses only these internal constants; no user or model SQL.
    const database = process.env.DB_NAME === 'lexvita_test' ? 'lexvita_test' : 'lexvita';
    const grants = [
      'SELECT (id, phone) ON Customer',
      'SELECT (id, customerId, stage, lastMovementDate) ON BenefitProcess',
      'SELECT (id, processId, code) ON ProcessPendingItem',
      'SELECT, INSERT, UPDATE (status) ON InboundEvent',
      'SELECT, INSERT, UPDATE (count) ON RateLimitBucket',
      'SELECT (id, customerId, channel, eventId), INSERT ON Handoff',
      'SELECT (id), INSERT ON AuditEvent',
    ];
    for (const grant of grants) {
      const [privileges, table] = grant.split(' ON ');
      await admin.$executeRaw(Prisma.raw(`GRANT ${privileges} ON ${database}.${table} TO 'lexvita_runtime'@'%'`));
    }
  } finally { await admin.$disconnect(); }
  console.log('Migrations, seed and runtime privileges ready');
}

async function main() {
  const mode = process.argv[2];
  if (mode === 'initialize') return initialize();
  if (mode === 'test') {
    const secrets = readSecrets('/run/tests/database.json', ['migration', 'runtime']);
    return execute(['--experimental-vm-modules', 'node_modules/jest/bin/jest.js', '--config', 'jest.integration.config.cjs', '--runInBand'], {
      ...process.env, NODE_ENV: 'test', TEST_DATABASE_URL: databaseUrl('lexvita_runtime', secrets.runtime),
      TEST_MIGRATION_DATABASE_URL: databaseUrl('lexvita_migrate', secrets.migration),
    });
  }
  const secrets = readSecrets('/run/runtime/application.json', ['runtime', 'webhook', 'audit']);
  const url = databaseUrl('lexvita_runtime', secrets.runtime);
  const env = {
    ...process.env, DATABASE_URL: url,
    WEBHOOK_SECRET: secrets.webhook, AUDIT_SECRET: secrets.audit,
    LLM_PROVIDER: process.env.LLM_PROVIDER || 'fake',
    HOST: '0.0.0.0',
  };
  if (mode === 'api') return execute(['dist/main.js'], env);
  throw new Error('Invalid container mode');
}

main().catch(() => { console.error('Container operation failed; no service was started successfully'); process.exitCode = 1; });
