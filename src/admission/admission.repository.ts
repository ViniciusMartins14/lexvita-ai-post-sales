import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { isDigest, isEventId } from '../infrastructure/database/digests';
import { PersistenceError } from '../infrastructure/database/persistence-error';

export interface AdmissionInput {
  readonly eventId: string;
  readonly subjectDigest: string;
  readonly payloadDigest: string;
}

export type AdmissionResult = 'admitted' | 'replay' | 'rate_limited';

export class AdmissionRepository {
  constructor(private readonly client: PrismaClient, private readonly phoneLimit = 10, private readonly globalLimit = 100) {
    if (!Number.isSafeInteger(phoneLimit) || phoneLimit < 1 ||
      !Number.isSafeInteger(globalLimit) || globalLimit < 1) throw new Error('Invalid admission limits');
  }

  async admit(input: AdmissionInput): Promise<AdmissionResult> {
    if (!isEventId(input.eventId) || !isDigest(input.subjectDigest) || !isDigest(input.payloadDigest)) {
      throw new PersistenceError();
    }
    try {
      return await this.client.$transaction(async (tx): Promise<AdmissionResult> => {
        const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT UTC_TIMESTAMP(3) AS now`;
        if (!clock || !(clock.now instanceof Date) || !Number.isFinite(clock.now.getTime())) throw new PersistenceError();
        const expiresAt = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
        try {
          await tx.inboundEvent.create({ data: {
            channel: 'whatsapp', eventId: input.eventId,
            subjectDigest: input.subjectDigest, payloadDigest: input.payloadDigest,
            receivedAt: clock.now, expiresAt, status: 'ADMITTED',
          } });
        } catch (error: unknown) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return 'replay';
          throw error;
        }

        const windowStart = new Date(Math.floor(clock.now.getTime() / 60000) * 60000);
        // Every transaction locks its phone before the global bucket; no reverse ordering.
        // Over-quota phones cannot consume the remaining global budget.
        for (const bucket of [
          { scope: 'phone', digest: input.subjectDigest, limit: this.phoneLimit },
          { scope: 'global', digest: '0'.repeat(64), limit: this.globalLimit },
        ]) {
          await tx.$executeRaw`
            INSERT INTO RateLimitBucket (scope, subjectDigest, windowStart, count, expiresAt)
            VALUES (${bucket.scope}, ${bucket.digest}, ${windowStart}, 0, ${expiresAt})
            ON DUPLICATE KEY UPDATE count = count`;
          const changed = await tx.rateLimitBucket.updateMany({
            where: {
              scope: bucket.scope, subjectDigest: bucket.digest, windowStart, count: { lt: bucket.limit },
            }, data: { count: { increment: 1 } },
          });
          if (changed.count !== 1) {
            await tx.inboundEvent.update({
              where: { channel_eventId: { channel: 'whatsapp', eventId: input.eventId } },
              data: { status: 'RATE_LIMITED' },
            });
            return 'rate_limited';
          }
        }
        return 'admitted';
      }, { maxWait: 5000, timeout: 10000, isolationLevel: 'ReadCommitted' });
    } catch {
      // Driver errors, lock timeouts and rollback never turn into an admission.
      throw new PersistenceError();
    }
  }
}
