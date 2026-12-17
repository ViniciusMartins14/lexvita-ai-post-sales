import type { PostSalesModel } from './model';
import { asksForPaymentDetails } from './message-policy';

export class OfflinePostSalesModel implements PostSalesModel {
  decide(message: string, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const words = message.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    if (/\b(atendente|humano|humana|atendimento humano)\b/.test(words)) {
      return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"CUSTOMER_REQUEST"}' });
    }
    if (!asksForPaymentDetails(words) &&
      /\b(andamento|etapa|pendencias?|movimentacao|status|meu processo|minha solicitacao)\b/.test(words)) {
      return Promise.resolve({ name: 'consultar_andamento', arguments: '{}' });
    }
    return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"OUT_OF_SCOPE"}' });
  }
}
