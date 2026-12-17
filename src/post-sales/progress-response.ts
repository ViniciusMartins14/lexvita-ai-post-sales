import { isRecord } from './model';

const STAGES = {
  RECEIVED: 'recebido',
  IN_ANALYSIS: 'em análise',
  APPROVED: 'aprovado',
  DENIED: 'indeferido',
} as const;

const PENDING_ITEMS = {
  IDENTITY_DOCUMENT: 'documento de identidade',
  BIRTH_CERTIFICATE: 'certidão de nascimento',
  BANK_DETAILS: 'dados bancários',
} as const;

function lookup(labels: Readonly<Record<string, string>>, code: unknown): string | undefined {
  return typeof code === 'string' && Object.hasOwn(labels, code) ? labels[code] : undefined;
}

export function progressResponse(facts: unknown): string | null {
  if (!isRecord(facts)) return null;
  const stage = lookup(STAGES, facts['stage']);
  const date = facts['lastMovementDate'];
  const items: unknown = facts['pendingItems'];
  if (!stage || !(date instanceof Date) || !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() < 1900 || date.getTime() > Date.now() ||
    date.getTime() % 86400000 !== 0 || !Array.isArray(items) || items.length > 3) return null;

  const labels = new Set<string>();
  for (const item of items as unknown[]) {
    const label = isRecord(item) ? lookup(PENDING_ITEMS, item['code']) : undefined;
    if (!label || labels.has(label)) return null;
    labels.add(label);
  }
  const isoDate = date.toISOString();
  const movement = [isoDate.slice(8, 10), isoDate.slice(5, 7), isoDate.slice(0, 4)].join('/');
  const pending = labels.size ? [...labels].join(', ') : 'nenhuma registrada';
  return `Olá! Seu processo está ${stage}. Última movimentação: ${movement}. Pendências: ${pending}.`;
}
