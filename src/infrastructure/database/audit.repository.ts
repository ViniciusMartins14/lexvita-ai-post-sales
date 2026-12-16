import { randomUUID } from 'node:crypto';
import { AuditAction, AuditDecision, HandoffReason, ToolName, type PrismaClient } from '../../generated/prisma/client';
import { isDigest, isEventId } from './digests';
import { PersistenceError } from './persistence-error';

export interface AuditInput {
  readonly eventId: string;
  readonly action: AuditAction;
  readonly decision: AuditDecision;
  readonly toolName?: ToolName;
  readonly reason?: HandoffReason;
  readonly messageDigest: string;
  readonly messageLength: number;
  readonly durationMs: number;
}

export class AuditRepository {
  constructor(private readonly client: PrismaClient) {}

  async append(input: AuditInput): Promise<void> {
    if (!isEventId(input.eventId) || !isDigest(input.messageDigest) ||
      !Object.values(AuditAction).includes(input.action) || !Object.values(AuditDecision).includes(input.decision) ||
      (input.toolName !== undefined && !Object.values(ToolName).includes(input.toolName)) ||
      (input.reason !== undefined && !Object.values(HandoffReason).includes(input.reason)) ||
      !Number.isSafeInteger(input.messageLength) || input.messageLength < 0 || input.messageLength > 2000 ||
      !Number.isSafeInteger(input.durationMs) || input.durationMs < 0 || input.durationMs > 60000) {
      throw new PersistenceError();
    }
    try {
      await this.client.auditEvent.create({ data: {
        id: randomUUID(), channel: 'whatsapp', eventId: input.eventId,
        action: input.action, decision: input.decision,
        toolName: input.toolName ?? null, reason: input.reason ?? null,
        messageDigest: input.messageDigest, messageLength: input.messageLength, durationMs: input.durationMs,
      }, select: { id: true } });
    } catch { throw new PersistenceError(); }
  }
}
