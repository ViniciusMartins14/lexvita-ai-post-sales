import { randomUUID } from 'node:crypto';
import { HandoffReason, type PrismaClient } from '../../generated/prisma/client';
import type { CustomerContext } from '../../post-sales/domain/customer-context';
import { isCanonicalPhone } from '../../post-sales/domain/phone';
import { digestValue, isDigest, isEventId } from './digests';
import { PersistenceError } from './persistence-error';

export class ProcessRepository {
  constructor(private readonly client: PrismaClient, private readonly digestKey: string) {}

  private async matchesCustomer(client: Pick<PrismaClient, 'customer'>, context: CustomerContext): Promise<boolean> {
    const customer = await client.customer.findUnique({
      where: { id: context.customerId }, select: { phone: true },
    });
    return customer !== null && digestValue(this.digestKey, 'phone', customer.phone) === context.subjectDigest;
  }

  async resolveCustomer(authenticatedPhone: string): Promise<CustomerContext | null> {
    if (!isCanonicalPhone(authenticatedPhone)) throw new PersistenceError();
    try {
      const customer = await this.client.customer.findUnique({
        where: { phone: authenticatedPhone }, select: { id: true },
      });
      return customer ? Object.freeze({
        customerId: customer.id,
        subjectDigest: digestValue(this.digestKey, 'phone', authenticatedPhone),
      }) : null;
    } catch {
      throw new PersistenceError();
    }
  }

  async findProgress(context: CustomerContext): Promise<{
    stage: 'RECEIVED' | 'IN_ANALYSIS' | 'APPROVED' | 'DENIED';
    lastMovementDate: Date;
    pendingItems: { code: 'IDENTITY_DOCUMENT' | 'BIRTH_CERTIFICATE' | 'BANK_DETAILS' }[];
  } | null> {
    if (!isEventId(context.customerId) || !isDigest(context.subjectDigest)) throw new PersistenceError();
    try {
      if (!await this.matchesCustomer(this.client, context)) return null;
      return await this.client.benefitProcess.findUnique({
        where: { customerId: context.customerId },
        select: {
          stage: true, lastMovementDate: true,
          pendingItems: { select: { code: true }, orderBy: { code: 'asc' } },
        },
      });
    } catch {
      throw new PersistenceError();
    }
  }

  async openHandoff(context: CustomerContext, eventId: string, reason: HandoffReason): Promise<string> {
    if (!isEventId(context.customerId) || !isDigest(context.subjectDigest) || !isEventId(eventId) ||
      !Object.values(HandoffReason).includes(reason)) throw new PersistenceError();
    try {
      return await this.client.$transaction(async (tx) => {
        if (!await this.matchesCustomer(tx, context)) throw new PersistenceError();
        const event = await tx.inboundEvent.findFirst({
          where: { channel: 'whatsapp', eventId, subjectDigest: context.subjectDigest, status: 'ADMITTED' },
          select: { eventId: true },
        });
        if (!event) throw new PersistenceError();
        const handoff = await tx.handoff.upsert({
          where: { channel_eventId: { channel: 'whatsapp', eventId } },
          create: { id: randomUUID(), customerId: context.customerId, channel: 'whatsapp', eventId, reason },
          update: {}, select: { id: true, customerId: true },
        });
        if (handoff.customerId !== context.customerId) throw new PersistenceError();
        return handoff.id;
      });
    } catch {
      throw new PersistenceError();
    }
  }
}
