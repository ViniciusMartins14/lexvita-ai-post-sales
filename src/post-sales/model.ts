import type { IntentSignal } from './message-policy';

export const POST_SALES_MODEL = Symbol('POST_SALES_MODEL');

export interface PostSalesModel {
  decide(intent: IntentSignal, signal: AbortSignal): Promise<unknown>;
}

export const TOOL_NAMES = ['consultar_andamento', 'transferir_para_atendente'] as const;
export const MODEL_HANDOFF_REASONS = ['OUT_OF_SCOPE', 'CUSTOMER_REQUEST'] as const;
type ModelHandoffReason = typeof MODEL_HANDOFF_REASONS[number];

export type Decision =
  | { readonly name: 'consultar_andamento' | 'refuse' }
  | { readonly name: 'transferir_para_atendente'; readonly reason: ModelHandoffReason };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseDecision(value: unknown): Decision | null {
  if (!isRecord(value) || Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, 'name') || !Object.hasOwn(value, 'arguments') ||
    typeof value['arguments'] !== 'string' || value['arguments'].length > 256) return null;

  const source = value['arguments'];
  let args: unknown;
  try { args = JSON.parse(source); } catch { return null; }
  if (!isRecord(args)) return null;
  switch (value['name']) {
    case 'consultar_andamento':
    case 'refuse':
      return Object.keys(args).length === 0 ? { name: value['name'] } : null;
    case 'transferir_para_atendente': {
      if (Object.keys(args).length !== 1 || !Object.hasOwn(args, 'reason')) return null;
      const allowed = MODEL_HANDOFF_REASONS.find((candidate) => candidate === args['reason']);
      // A valid one-field object contains exactly one key and one string value.
      if (source.match(/"(?:[^"\\]|\\[\s\S])*"/gu)?.length !== 2) return null;
      return allowed ? { name: 'transferir_para_atendente', reason: allowed } : null;
    }
    default:
      return null;
  }
}
