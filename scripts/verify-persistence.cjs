const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createPrismaClient } = require('../dist/infrastructure/database/prisma-client.js');
const { seedDatabase } = require('../dist/infrastructure/database/seed.js');

async function snapshot(client) {
  const customers = await client.customer.findMany({ orderBy: { id: 'asc' } });
  const processes = await client.benefitProcess.findMany({ orderBy: { id: 'asc' } });
  const pendingItems = await client.processPendingItem.findMany({ orderBy: { id: 'asc' } });
  return {
    customers: customers.length, processes: processes.length, pendingItems: pendingItems.length,
    checksum: createHash('sha256').update(JSON.stringify({ customers, processes, pendingItems })).digest('hex'),
  };
}

async function main() {
  const secrets = JSON.parse(fs.readFileSync('/run/initialize/database.json', 'utf8'));
  for (const key of ['root', 'migration', 'runtime']) assert.match(secrets[key], /^[a-f0-9]{64}$/);
  assert.equal(new Set([secrets.root, secrets.migration, secrets.runtime]).size, 3);
  const host = process.env.DB_HOST || 'mysql';
  const database = process.env.DB_NAME || 'lexvita';
  assert.ok(['mysql', 'mysql-test'].includes(host));
  assert.ok(['lexvita', 'lexvita_test'].includes(database));
  const url = (user, password) => `mysql://${user}:${password}@${host}:3306/${database}`;
  const migration = createPrismaClient(url('lexvita_migrate', secrets.migration));
  const runtime = createPrismaClient(url('lexvita_runtime', secrets.runtime));
  try {
    const [version] = await migration.$queryRaw`SELECT VERSION() AS version`;
    const [migrationRole] = await migration.$queryRaw`SELECT CURRENT_USER() AS role`;
    const [runtimeRole] = await runtime.$queryRaw`SELECT CURRENT_USER() AS role`;
    assert.equal(migrationRole.role, 'lexvita_migrate@%');
    assert.equal(runtimeRole.role, 'lexvita_runtime@%');
    const migrations = await migration.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
    assert.equal(migrations.length, 1);
    const before = await snapshot(migration);
    await seedDatabase(migration);
    await seedDatabase(migration);
    assert.deepEqual(await snapshot(migration), before);
    assert.deepEqual([before.customers, before.processes, before.pendingItems], [2, 2, 1]);
    const grants = await runtime.$queryRaw`SHOW GRANTS`;
    const grantText = grants.map((row) => Object.values(row).join(' ')).join('\n');
    assert.doesNotMatch(grantText, /ALL PRIVILEGES|GRANT OPTION|\bCREATE\b|\bDROP\b|\bALTER\b|\bDELETE\b|internalObservation/i);
    await assert.rejects(runtime.$queryRaw`SELECT internalObservation FROM BenefitProcess`);
    await assert.rejects(runtime.$executeRaw`UPDATE Customer SET phone = phone WHERE id = 'd4bc6c62-bb66-4d2a-8e98-351d8665e101'`);
    await assert.rejects(runtime.$executeRaw`UPDATE BenefitProcess SET stage = stage WHERE customerId = 'd4bc6c62-bb66-4d2a-8e98-351d8665e101'`);
    await assert.rejects(runtime.$queryRaw`SELECT * FROM _prisma_migrations`);
    await assert.rejects(runtime.$executeRaw`UPDATE InboundEvent SET subjectDigest = subjectDigest WHERE 1 = 0`);
    await assert.rejects(runtime.$executeRaw`UPDATE RateLimitBucket SET scope = scope WHERE 1 = 0`);
    console.log(JSON.stringify({
      version: version.version, migrationRole: migrationRole.role, runtimeRole: runtimeRole.role,
      distinctCredentials: true, migrations: migrations.map((row) => row.migration_name),
      seedIdempotent: true, snapshot: before, runtimePrivilegesVerified: true,
    }));
  } finally { await Promise.all([migration.$disconnect(), runtime.$disconnect()]); }
}

main().catch(() => { console.error('Persistence verification failed'); process.exitCode = 1; });
