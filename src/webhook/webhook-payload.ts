import { isEventId } from '../infrastructure/database/digests';
import { normalizePhone } from '../post-sales/domain/phone';

export const MAX_WEBHOOK_BYTES = 16 * 1024;
export const MAX_MESSAGE_CODE_POINTS = 2000;

export interface WebhookPayload {
  readonly eventId: string;
  readonly phone: string;
  readonly message: string;
}

export function parseWebhookPayload(rawBody: Buffer): WebhookPayload | null {
  let source: string;
  let parsed: unknown;
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawBody);
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (Object.keys(parsed).length !== 3 ||
    !('eventId' in parsed) || !('phone' in parsed) || !('message' in parsed) ||
    typeof parsed.eventId !== 'string' || !isEventId(parsed.eventId) ||
    typeof parsed.phone !== 'string' || typeof parsed.message !== 'string') return null;

  // A valid flat object has exactly three key and three value string tokens.
  // JSON.parse otherwise discards earlier duplicate keys, including escaped aliases.
  if (source.match(/"(?:[^"\\]|\\[\s\S])*"/gu)?.length !== 6) return null;
  const phone = normalizePhone(parsed.phone);
  const message = parsed.message;
  if (!phone || !message.trim() || [...message].length > MAX_MESSAGE_CODE_POINTS ||
    /\p{Surrogate}/u.test(message)) return null;
  return { eventId: parsed.eventId, phone, message };
}
