import { isRecord, MODEL_HANDOFF_REASONS, TOOL_NAMES, type PostSalesModel } from './model';
import type { IntentSignal } from './message-policy';

const INTENT_TEXT: Readonly<Record<IntentSignal, string>> = Object.freeze({
  progress: 'Sinal de consulta de andamento do próprio processo.',
  progress_uncertain: 'Sinais de consulta de andamento do próprio processo e de dúvida sobre o atendimento automático.',
  human: 'Sinal de pedido de atendimento humano.',
  unclear: 'Intenção indeterminada para o escopo do andamento.',
});

const PERSONA = [
  'Você representa o atendimento pós-venda da LexVita e classifica mensagens em português.',
  'Use consultar_andamento apenas para a etapa, última movimentação e pendências do processo da própria cliente.',
  'Use transferir_para_atendente para pedidos de atendimento, perguntas sobre valores, prazos ou dados fora desse escopo.',
  'Classifique o sinal produzido pelo backend e mantenha o escopo do atendimento.',
  'Quando houver dúvida junto do pedido de andamento, escolha se a consulta basta ou se é melhor encaminhar.',
  'Solicite no máximo uma ferramenta e não escreva uma resposta para a cliente.',
].join(' ');

const TOOLS = [
  { type: 'function', function: {
    name: TOOL_NAMES[0], description: 'Consulta os fatos autorizados sobre o andamento do processo atual.',
    strict: true, parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
  } },
  { type: 'function', function: {
    name: TOOL_NAMES[1], description: 'Solicita atendimento humano por pedido da cliente ou questão fora do escopo.',
    strict: true, parameters: {
      type: 'object', properties: { reason: { type: 'string', enum: MODEL_HANDOFF_REASONS } },
      required: ['reason'], additionalProperties: false,
    },
  } },
];

async function readResponse(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Model unavailable');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      const chunk: unknown = part.value;
      if (!ArrayBuffer.isView(chunk)) throw new Error('Invalid model response');
      length += chunk.byteLength;
      if (length > 32 * 1024) {
        await reader.cancel();
        throw new Error('Model response too large');
      }
      chunks.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    }
    const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    return payload;
  } finally {
    reader.releaseLock();
  }
}

export class OpenAiPostSalesModel implements PostSalesModel {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async decide(intent: IntentSignal, signal: AbortSignal): Promise<unknown> {
    if (!Object.hasOwn(INTENT_TEXT, intent)) throw new Error('Invalid intent signal');
    const response = await this.request('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { Authorization: 'Bearer ' + this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model, store: false, max_completion_tokens: 256,
        messages: [{ role: 'system', content: PERSONA }, { role: 'user', content: INTENT_TEXT[intent] }],
        tools: TOOLS, tool_choice: 'auto', parallel_tool_calls: false,
      }),
    });
    const payload = await readResponse(response);
    if (!isRecord(payload) || !Array.isArray(payload['choices']) || payload['choices'].length !== 1) return null;
    const choice: unknown = payload['choices'][0];
    if (!isRecord(choice) || !isRecord(choice['message'])) return null;
    const result = choice['message'];
    const calls: unknown = result['tool_calls'];
    if (typeof result['refusal'] === 'string' && result['refusal'] && calls === undefined) {
      return { name: 'refuse', arguments: '{}' };
    }
    if (choice['finish_reason'] !== 'tool_calls' || !Array.isArray(calls) || calls.length !== 1 ||
      (result['content'] !== null && result['content'] !== '') || result['refusal']) return null;
    const call: unknown = calls[0];
    if (!isRecord(call) || call['type'] !== 'function' || !isRecord(call['function'])) return null;
    return { name: call['function']['name'], arguments: call['function']['arguments'] };
  }
}
