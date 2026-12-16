import { randomBytes, randomUUID } from 'node:crypto';
import { AdmissionRepository } from '../src/admission/admission.repository';
import { AuditRepository } from '../src/infrastructure/database/audit.repository';
import { createPrismaClient } from '../src/infrastructure/database/prisma-client';
import { digestValue, isEventId } from '../src/infrastructure/database/digests';
import { PersistenceError } from '../src/infrastructure/database/persistence-error';
import { ProcessRepository } from '../src/infrastructure/database/process.repository';
import { validEnvironment } from './fixtures/environment';

describe('persistence input boundaries without database access', () => {
  const key = randomBytes(32).toString('hex');
  const client = createPrismaClient(validEnvironment()['DATABASE_URL'] ?? '');

  afterAll(async () => { await client.$disconnect(); });

  it('domain-separates digests and never returns the original phone', () => {
    const phone = '+5511999990001';
    const digest = digestValue(key, 'phone', phone);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain(phone);
    expect(digest).not.toBe(digestValue(key, 'message', phone));
    expect(digest).toBe(digestValue(key, 'phone', phone));
  });

  it('rejects non-UUID event IDs', () => {
    expect(isEventId(randomUUID())).toBe(true);
    expect(isEventId('arbitrary-message-containing-personal-data')).toBe(false);
  });

  it('rejects invalid admission data before connecting to the database', async () => {
    await expect(new AdmissionRepository(client).admit({
      eventId: 'invalid', subjectDigest: 'invalid', payloadDigest: 'invalid',
    })).rejects.toBeInstanceOf(PersistenceError);
  });

  it('rejects invalid quota configuration', () => {
    expect(() => new AdmissionRepository(client, 0)).toThrow('Invalid admission limits');
    expect(() => new AdmissionRepository(client, 1, -1)).toThrow('Invalid admission limits');
  });

  it('rejects invalid identity context and phone before connecting', async () => {
    const repository = new ProcessRepository(client, key);
    await expect(repository.resolveCustomer("' OR 1=1 --")).rejects.toBeInstanceOf(PersistenceError);
    await expect(repository.findProgress({ customerId: 'invalid', subjectDigest: 'invalid' })).rejects.toBeInstanceOf(PersistenceError);
    await expect(repository.openHandoff({ customerId: randomUUID(), subjectDigest: 'invalid' }, randomUUID(), 'CUSTOMER_REQUEST'))
      .rejects.toBeInstanceOf(PersistenceError);
  });

  it('rejects invalid audit metadata without storing free text', async () => {
    await expect(new AuditRepository(client).append({
      eventId: randomUUID(), action: 'TOOL', decision: 'ACCEPTED',
      messageDigest: 'invalid', messageLength: 10, durationMs: 1,
    })).rejects.toBeInstanceOf(PersistenceError);
  });

  it('rejects unsupported URL protocols and unhandled URL options', () => {
    expect(() => createPrismaClient('invalid-sensitive-sentinel')).toThrow('Invalid database configuration');
    expect(() => createPrismaClient('mysql://user:pass@remote.example/lexvita')).toThrow('Remote database TLS is not configured');
    expect(() => createPrismaClient('postgresql://user:pass@localhost/lexvita')).toThrow('Invalid database configuration');
    expect(() => createPrismaClient('mysql://user:pass@localhost/lexvita?sslaccept=accept_invalid_certs'))
      .toThrow('Invalid database configuration');
  });
});
