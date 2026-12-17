import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request, { type Test } from 'supertest';

export const TEST_PHONE = '+5511999990001';

export function webhookBody(phone = TEST_PHONE, message = 'Olá', eventId = randomUUID()): string {
  return JSON.stringify({ eventId, phone, message });
}

export function signatureFor(key: string, timestamp: string, raw: string | Buffer): string {
  return 'sha256=' + createHmac('sha256', Buffer.from(key, 'hex'))
    .update(timestamp + '.').update(raw).digest('hex');
}

export function signedWebhook(
  server: Server,
  key: string,
  raw: string,
  timestamp = String(Math.floor(Date.now() / 1000)),
): Test {
  return request(server).post('/webhooks/whatsapp')
    .set('X-Webhook-Timestamp', timestamp)
    .set('X-Webhook-Signature', signatureFor(key, timestamp, raw))
    .type('json')
    .send(raw);
}
