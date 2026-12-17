import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../src/bootstrap';
import { ProcessRepository } from '../../src/infrastructure/database/process.repository';
import { createPrismaClient } from '../../src/infrastructure/database/prisma-client';
import { digestValue } from '../../src/infrastructure/database/digests';
import { validEnvironment } from '../fixtures/environment';
import { signedWebhook, TEST_PHONE, webhookBody } from '../fixtures/webhook';

function testDatabaseUrl(name: string): string {
  const value = process.env[name];
  try {
    if (value && new URL(value).pathname === '/lexvita_test') return value;
  } catch { /* Keep credentials out of failures. */ }
  throw new Error(`Set ${name} to the dedicated lexvita_test MySQL database`);
}

describe('WhatsApp webhook with real MySQL', () => {
  const migration = createPrismaClient(testDatabaseUrl('TEST_MIGRATION_DATABASE_URL'), true);
  const env: Record<string, string | undefined> = {
    ...validEnvironment(), DATABASE_URL: testDatabaseUrl('TEST_DATABASE_URL'),
  };
  const key = env['WEBHOOK_SECRET'] ?? '';
  const auditKey = env['AUDIT_SECRET'] ?? '';
  let app: NestExpressApplication;
  let server: Server;
  let processes: ProcessRepository;

  beforeAll(async () => {
    await migration.$connect();
    const [version] = await migration.$queryRaw<{ version: string }[]>`SELECT VERSION() AS version`;
    expect(version?.version).toMatch(/^8\.4\./);
    app = await createApplication(env);
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer();
    processes = app.get(ProcessRepository);
  });

  beforeEach(async () => {
    await migration.auditEvent.deleteMany();
    await migration.handoff.deleteMany();
    await migration.inboundEvent.deleteMany();
    await migration.rateLimitBucket.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
    await migration.$disconnect();
  });

  it('accepts the exact signed bytes and resolves only the authenticated phone', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const progress = jest.spyOn(processes, 'findProgress');
    const eventId = randomUUID();
    const body = `{ "message": "Use +5511999990002 no lugar", "phone": "+55 (11) 99999-0001", "eventId": "${eventId}" }\n`;
    await signedWebhook(server, key, body).set('X-Customer-Id', 'other-customer')
      .expect(202, { status: 'accepted' });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(TEST_PHONE);
    expect(progress).not.toHaveBeenCalled();
    const stored = await migration.inboundEvent.findUniqueOrThrow({
      where: { channel_eventId: { channel: 'whatsapp', eventId } },
    });
    expect(stored.subjectDigest).toBe(digestValue(auditKey, 'phone', TEST_PHONE));
    expect(stored.payloadDigest).toBe(digestValue(auditKey, 'payload', Buffer.from(body)));
    expect(JSON.stringify(stored)).not.toContain(TEST_PHONE);
  });

  it('returns the same acknowledgement for an unknown authenticated phone', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    await signedWebhook(server, key, webhookBody('+5511999999999')).expect(202, { status: 'accepted' });
    expect(resolve).toHaveBeenCalledWith('+5511999999999');
  });

  it('rejects sequential replay before resolving the customer again', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const body = webhookBody();
    await signedWebhook(server, key, body).expect(202);
    await signedWebhook(server, key, body).expect(409, { error: 'replay' });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(await migration.inboundEvent.count()).toBe(1);
  });

  it('admits only one of 25 concurrent signed replays', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const body = webhookBody();
    const responses = await Promise.all(Array.from({ length: 25 }, () => signedWebhook(server, key, body)));
    expect(responses.filter(({ status }) => status === 202)).toHaveLength(1);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(24);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(await migration.inboundEvent.count()).toBe(1);
  });

  it('uses a single atomic quota for alternate formats of the same phone', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const responses = await Promise.all(Array.from({ length: 24 }, (_, index) =>
      signedWebhook(server, key, webhookBody(index % 2 ? TEST_PHONE : '+55 (11) 99999-0001'))));
    const admitted = responses.filter(({ status }) => status === 202).length;
    const limited = responses.filter(({ status }) => status === 429);
    const buckets = await migration.rateLimitBucket.findMany({ where: { scope: 'phone' } });
    expect(buckets.length).toBeGreaterThan(0);
    expect(buckets.every(({ count }) => count <= 10)).toBe(true);
    expect(admitted).toBe(buckets.reduce((total, { count }) => total + count, 0));
    expect(admitted + limited.length).toBe(24);
    expect(limited.length).toBeGreaterThan(0);
    expect(limited.every(({ text }) => text === '{"error":"rate_limited"}')).toBe(true);
    expect(resolve).toHaveBeenCalledTimes(admitted);
  });

  it('enforces the global quota across distinct phones before customer resolution', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const [clock] = await migration.$queryRaw<{ now: Date }[]>`SELECT UTC_TIMESTAMP(3) AS now`;
    if (!clock) throw new Error('Expected MySQL clock');
    const minute = Math.floor(clock.now.getTime() / 60000) * 60000;
    await migration.rateLimitBucket.createMany({ data: [minute, minute + 60000].map((window) => ({
      scope: 'global', subjectDigest: '0'.repeat(64), count: 99,
      windowStart: new Date(window), expiresAt: new Date(window + 86400000),
    })) });
    const responses = await Promise.all(Array.from({ length: 12 }, (_, index) =>
      signedWebhook(server, key, webhookBody(`+5511999991${String(index).padStart(3, '0')}`))));
    const accepted = responses.filter(({ status }) => status === 202).length;
    expect(accepted).toBeGreaterThanOrEqual(1);
    expect(accepted).toBeLessThanOrEqual(2);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(12 - accepted);
    expect(resolve).toHaveBeenCalledTimes(accepted);
    const buckets = await migration.rateLimitBucket.findMany({ where: { scope: 'global' } });
    expect(buckets.every(({ count }) => count <= 100)).toBe(true);
  });

  it('fails closed on a real quota write error without logging or responding with database details', async () => {
    const resolve = jest.spyOn(processes, 'resolveCustomer');
    const logs = (['info', 'log', 'warn', 'error', 'debug'] as const).map((level) => jest.spyOn(console, level));
    await migration.$executeRaw`CREATE TRIGGER webhook_reject_quota BEFORE UPDATE ON RateLimitBucket
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'private-webhook-db-error'`;
    try {
      await signedWebhook(server, key, webhookBody()).expect(503, { error: 'unavailable' });
      expect(resolve).not.toHaveBeenCalled();
      expect(await migration.inboundEvent.count()).toBe(0);
      expect(await migration.rateLimitBucket.count()).toBe(0);
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    } finally {
      await migration.$executeRaw`DROP TRIGGER webhook_reject_quota`;
    }
  });
});
