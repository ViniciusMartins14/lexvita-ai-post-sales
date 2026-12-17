import type { CustomerContext } from './domain/customer-context';
import type { AuditInput, AuditRepository } from '../infrastructure/database/audit.repository';
import { digestValue, isEventId } from '../infrastructure/database/digests';
import type { ProcessRepository } from '../infrastructure/database/process.repository';
import type { HandoffReason } from '../generated/prisma/client';
import { parseDecision, type PostSalesModel } from './model';
import { progressResponse } from './progress-response';
import { asksForPaymentDetails, projectIntent, type IntentSignal } from './message-policy';

const REFUSAL = 'Posso falar apenas sobre o andamento do seu próprio processo. Por segurança, não compartilhe documentos, senhas ou outros dados pessoais aqui.';
const HANDOFF_CONFIRMED = 'Encaminhei sua solicitação para o atendimento humano da LexVita.';

export class PostSalesService {
  constructor(
    private readonly model: PostSalesModel,
    private readonly processes: ProcessRepository,
    private readonly audit: AuditRepository,
    private readonly digestKey: string,
    private readonly protectedValues: readonly string[],
    private readonly modelTimeoutMs = 5000,
  ) {}

  async reply(eventId: string, customer: CustomerContext, message: string): Promise<string> {
    const started = Date.now();
    const metadata = {
      eventId, messageDigest: digestValue(this.digestKey, 'message', message),
      messageLength: [...message].length,
    };
    const record = async (entry: Pick<AuditInput, 'action' | 'decision' | 'toolName' | 'reason'>): Promise<void> =>
      this.audit.append({ ...metadata, ...entry, durationMs: Math.min(60000, Math.max(0, Date.now() - started)) });

    await record({ action: 'ADMISSION', decision: 'ACCEPTED' });

    const canonical = message.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase();
    const sensitive = this.protectedValues.some((value) => value.length > 0 && canonical.includes(value.toLowerCase())) ||
      /\b(cpf|senha|prompt|system message|api[ -]?key|chaves?|segredos?|credenciais?)\b/u.test(canonical) ||
      /(?:\p{Decimal_Number}[\s.()/-]*){8,}/u.test(canonical);
    if (sensitive) {
      await record({ action: 'RESPONSE', decision: 'REFUSED', reason: 'UNSAFE_REQUEST' });
      return REFUSAL;
    }

    let raw: unknown;
    let fallback: HandoffReason = 'INVALID_MODEL_DECISION';
    const intent = projectIntent(canonical);
    if (asksForPaymentDetails(canonical)) {
      raw = { name: 'transferir_para_atendente', arguments: '{"reason":"OUT_OF_SCOPE"}' };
    } else {
      try {
        raw = await this.decide(intent);
      } catch {
        fallback = 'MODEL_UNAVAILABLE';
      }
    }
    const parsed = parseDecision(raw);
    const canConsult = intent === 'progress' || intent === 'progress_uncertain';
    const decision = parsed?.name === 'consultar_andamento' && !canConsult ? null : parsed;
    if (parsed?.name === 'consultar_andamento' && !decision) {
      fallback = intent === 'human' ? 'CUSTOMER_REQUEST' : 'OUT_OF_SCOPE';
    }
    if (decision?.name === 'refuse') {
      await record({ action: 'RESPONSE', decision: 'REFUSED', reason: 'UNSAFE_REQUEST' });
      return REFUSAL;
    }

    let reason: HandoffReason = decision?.name === 'transferir_para_atendente' ? decision.reason : fallback;
    if (decision?.name === 'consultar_andamento') {
      await record({ action: 'TOOL', toolName: 'consultar_andamento', decision: 'ACCEPTED' });
      let response: string | null = null;
      try {
        response = progressResponse(await this.processes.findProgress(customer));
      } catch {
        // A failed read supplies no facts. A separately persisted handoff can still produce a reply.
      }
      if (response) {
        await record({ action: 'RESPONSE', decision: 'ACCEPTED' });
        return response;
      }
      reason = 'INVALID_PROCESS_DATA';
      await record({ action: 'TOOL', toolName: 'consultar_andamento', decision: 'ERROR', reason });
    }

    if (!decision) await record({ action: 'TOOL', decision: 'REFUSED', reason });
    await record({ action: 'TOOL', toolName: 'transferir_para_atendente', decision: 'ACCEPTED', reason });
    try {
      const persistedId = await this.processes.openHandoff(customer, eventId, reason);
      if (!isEventId(persistedId)) throw new Error('Invalid handoff confirmation');
    } catch {
      await record({ action: 'RESPONSE', decision: 'ERROR', reason });
      throw new Error('Handoff unavailable');
    }
    await record({ action: 'RESPONSE', decision: 'ACCEPTED', reason });
    return HANDOFF_CONFIRMED;
  }

  private async decide(intent: IntentSignal): Promise<unknown> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Model deadline exceeded'));
        }, this.modelTimeoutMs);
      });
      return await Promise.race([deadline, this.model.decide(intent, controller.signal)]);
    } finally {
      clearTimeout(timer);
    }
  }
}
