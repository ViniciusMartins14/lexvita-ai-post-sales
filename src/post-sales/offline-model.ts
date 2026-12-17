import type { PostSalesModel } from './model';
import type { IntentSignal } from './message-policy';

export class OfflinePostSalesModel implements PostSalesModel {
  decide(intent: IntentSignal, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    if (intent === 'human') {
      return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"CUSTOMER_REQUEST"}' });
    }
    if (intent === 'progress') {
      return Promise.resolve({ name: 'consultar_andamento', arguments: '{}' });
    }
    return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"OUT_OF_SCOPE"}' });
  }
}
