import type { PostSalesModel } from './model';
import type { ModelInput } from './model-input';

export class OfflinePostSalesModel implements PostSalesModel {
  decide(input: ModelInput, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    // Deterministic outcomes for the seeded demo and offline tests.
    if (input.includes('HUMAN')) {
      return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"CUSTOMER_REQUEST"}' });
    }
    if (!input.includes('DOUBT') && !input.includes('NEGATION') &&
      (input.includes('PROGRESS') || (input.includes('SELF') && input.includes('CASE')))) {
      return Promise.resolve({ name: 'consultar_andamento', arguments: '{}' });
    }
    return Promise.resolve({ name: 'transferir_para_atendente', arguments: '{"reason":"OUT_OF_SCOPE"}' });
  }
}
