const { createPrismaClient } = require('../dist/infrastructure/database/prisma-client.js');
const { seedDatabase } = require('../dist/infrastructure/database/seed.js');

async function main() {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('Missing migration configuration');
  const client = createPrismaClient(url);
  try { await seedDatabase(client); } finally { await client.$disconnect(); }
}

main().catch(() => { console.error('Seed failed'); process.exitCode = 1; });
