import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_TIMESTAMP_SKEW_SECONDS = 300;

export function hasValidSignature(
  rawBody: Buffer,
  timestamp: string | undefined,
  signature: string | undefined,
  key: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!timestamp || !/^[1-9][0-9]{0,11}$/.test(timestamp) ||
    !signature || signature.length !== 71 || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) return false;

  const expected = createHmac('sha256', Buffer.from(key, 'hex'))
    .update(timestamp, 'ascii')
    .update('.', 'ascii')
    .update(rawBody)
    .digest();
  const matches = timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
  return matches && Math.abs(nowSeconds - Number(timestamp)) <= MAX_TIMESTAMP_SKEW_SECONDS;
}
