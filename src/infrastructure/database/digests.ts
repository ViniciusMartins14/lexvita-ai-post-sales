import { createHmac } from 'node:crypto';

export function digestValue(key: string, purpose: 'phone' | 'message' | 'payload', value: string | Buffer): string {
  return createHmac('sha256', Buffer.from(key, 'hex')).update(`${purpose}\0`).update(value).digest('hex');
}

export function isDigest(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

export function isEventId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}
