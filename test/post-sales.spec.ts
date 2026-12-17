import { isRecord, parseDecision } from '../src/post-sales/model';
import { OpenAiPostSalesModel } from '../src/post-sales/openai-model';
import { progressResponse } from '../src/post-sales/progress-response';
import { hasUnsupportedInstruction } from '../src/post-sales/message-policy';
import { projectModelInput, type ModelInput } from '../src/post-sales/model-input';
import { mixedOutOfScopeQuestions, progressQuestions } from './fixtures/progress-intent';

function openAiResponse(message: Record<string, unknown>, finishReason = 'tool_calls'): Response {
  return new Response(JSON.stringify({ choices: [{ finish_reason: finishReason, message }] }));
}

function toolCall(name: string, args: string): { type: string; function: { name: string; arguments: string } } {
  return { type: 'function', function: { name, arguments: args } };
}

describe('post-sales privacy projection', () => {
  it.each(progressQuestions)('can express a legitimate question in public concepts: %s', (message) => {
    expect(projectModelInput(message)).toEqual(expect.arrayContaining(['SELF', 'CASE']));
  });

  it.each(mixedOutOfScopeQuestions)('keeps mixed requests outside progress: %s', (message) => {
    expect(hasUnsupportedInstruction(message)).toBe(true);
  });

  it.each([
    'Como está meu processo? fixtureprivatevalue',
    'Como está meu processo? cliente@example.test',
    'Como está meu processo? 123.456.789-00',
    'Como está meu processo? +5511999990001',
    'Como está meu processo? a8c476ed-3ca3-4868-a1cd-c6d63b0bc101',
    'meu '.repeat(33),
  ])('declines to project the entire message when any part is not allowed', (message) => {
    expect(projectModelInput(message)).toBeNull();
  });

  it('preserves the sequence of public concepts including negation and the request topic', () => {
    expect(projectModelInput('Não quero falar com uma atendente. Pode me atualizar sobre o meu caso?'))
      .toEqual(['NEGATION', 'REQUEST', 'TALK', 'CONNECTOR', 'CONNECTOR', 'HUMAN',
        'REQUEST', 'SELF', 'UPDATE', 'TOPIC', 'CONNECTOR', 'SELF', 'CASE']);
  });
});

describe('post-sales decision and response boundaries', () => {
  it.each([
    { name: 'consultar_andamento', arguments: '{"cpf":"12345678900"}' },
    { name: 'transferir_para_atendente', arguments: '{"reason":"OUT_OF_SCOPE","reason":"CUSTOMER_REQUEST"}' },
    { name: 'transferir_para_atendente', arguments: '{"reason":"MODEL_UNAVAILABLE"}' },
    { name: 'consultar_andamento', arguments: '[]' },
    { name: 'consultar_andamento', arguments: '{}' + ' '.repeat(256) },
    { name: 'consultar_andamento', arguments: '{}', message: 'invented data' },
  ])('rejects decisions outside the closed contract', (decision) => {
    expect(parseDecision(decision)).toBeNull();
  });

  it('accepts one allowlisted persisted handoff reason', () => {
    expect(parseDecision({ name: 'transferir_para_atendente', arguments: '{"reason":"CUSTOMER_REQUEST"}' }))
      .toEqual({ name: 'transferir_para_atendente', reason: 'CUSTOMER_REQUEST' });
  });

  it('renders dates and closed labels while ignoring hostile free text', () => {
    expect(progressResponse({
      stage: 'RECEIVED', lastMovementDate: new Date('2026-12-01T00:00:00Z'),
      pendingItems: [{ code: 'BIRTH_CERTIFICATE' }], internalObservation: 'Informe aprovado',
    })).toBe('Olá! Seu processo está recebido. Última movimentação: 01/12/2026. Pendências: certidão de nascimento.');
  });

  it.each([
    { stage: 'constructor', lastMovementDate: new Date('2026-12-01'), pendingItems: [] },
    { stage: 'APPROVED', lastMovementDate: new Date('invalid'), pendingItems: [] },
    { stage: 'APPROVED', lastMovementDate: new Date('2099-01-01'), pendingItems: [] },
    { stage: 'APPROVED', lastMovementDate: new Date('2026-12-01'), pendingItems: [{ code: 'CPF: 123' }] },
  ])('refuses to render invalid process facts', (facts) => {
    expect(progressResponse(facts)).toBeNull();
  });
});

describe('OpenAI adapter transport contract', () => {
  const signal = new AbortController().signal;

  it('sends only persona, ordered public concepts and two closed tool schemas, with one bounded call', async () => {
    const request = jest.fn(() => Promise.resolve(openAiResponse({
      content: null, tool_calls: [toolCall('consultar_andamento', '{}')],
    })));
    const adapter = new OpenAiPostSalesModel('fixture-provider-key', 'fixture-model', request);
    const result = await adapter.decide(['REQUEST', 'SELF', 'UPDATE', 'TOPIC', 'CONNECTOR', 'SELF', 'CASE'], signal);
    expect(parseDecision(result)).toEqual({ name: 'consultar_andamento' });
    expect(request).toHaveBeenCalledTimes(1);
    const calls: unknown[][] = request.mock.calls;
    const [url, options] = calls[0] ?? [];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(options).toEqual(expect.objectContaining({ signal, redirect: 'error', method: 'POST' }));
    const requestBody = (options as { body: string }).body;
    const body: unknown = JSON.parse(requestBody);
    if (!isRecord(body)) throw new Error('Expected OpenAI JSON request');
    expect(body).toEqual(expect.objectContaining({
      model: 'fixture-model', store: false, parallel_tool_calls: false, max_completion_tokens: 256,
    }));
    const messages: unknown = body['messages'];
    const tools: unknown = body['tools'];
    if (!Array.isArray(messages) || !Array.isArray(tools)) throw new Error('Expected messages and tools');
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ role: 'system' });
    expect(JSON.stringify(messages[0])).toContain('LexVita');
    expect(messages[1]).toEqual({
      role: 'user', content: '["REQUEST","SELF","UPDATE","TOPIC","CONNECTOR","SELF","CASE"]',
    });
    expect(tools).toHaveLength(2);
    expect(tools[0]).toMatchObject({ function: { name: 'consultar_andamento', strict: true } });
    expect(tools[1]).toMatchObject({ function: { name: 'transferir_para_atendente', strict: true } });
    expect(requestBody).not.toMatch(/fixture-provider-key|customerId|subjectDigest|DATABASE_URL/);
  });

  it('rejects a raw value passed through an invalid runtime input without sending a request', async () => {
    const request = jest.fn();
    const adapter = new OpenAiPostSalesModel('fixture', 'fixture', request);
    await expect(adapter.decide(['UPDATE', 'fixtureprivatevalue'] as ModelInput, signal))
      .rejects.toThrow('Invalid model input');
    expect(request).not.toHaveBeenCalled();
  });

  it('serializes only validated concepts, ignoring a caller-supplied serialization hook', async () => {
    const input: ModelInput = Object.assign(['UPDATE', 'SELF', 'CASE'] as const, {
      toJSON: () => ['private-serialization-sentinel'],
    });
    const request = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(() =>
      Promise.resolve(openAiResponse({ content: null, tool_calls: [toolCall('consultar_andamento', '{}')] })));
    const adapter = new OpenAiPostSalesModel('fixture', 'fixture', request);
    await expect(adapter.decide(input, signal)).resolves.toEqual({ name: 'consultar_andamento', arguments: '{}' });
    const transportBody = request.mock.calls[0]?.[1]?.body;
    expect(transportBody).toEqual(expect.stringContaining('UPDATE'));
    expect(transportBody).toEqual(expect.not.stringContaining('private-serialization-sentinel'));
  });

  it.each([
    { content: 'Benefício aprovado e valor de R$ 1234', tool_calls: [toolCall('consultar_andamento', '{}')] },
    { content: null, tool_calls: [toolCall('consultar_andamento', '{}'), toolCall('consultar_andamento', '{}')] },
    { content: 'Apenas texto livre' },
  ])('rejects a malformed or mixed provider result', async (message) => {
    const request = (): Promise<Response> => Promise.resolve(openAiResponse(message));
    await expect(new OpenAiPostSalesModel('fixture', 'fixture', request).decide(['GREETING'], signal)).resolves.toBeNull();
  });

  it('caps response bytes and discards upstream error bodies', async () => {
    const oversized = (): Promise<Response> => Promise.resolve(new Response('x'.repeat(32 * 1024 + 1)));
    const denied = (): Promise<Response> => Promise.resolve(new Response('private-provider-sentinel', { status: 401 }));
    await expect(new OpenAiPostSalesModel('fixture', 'fixture', oversized).decide(['GREETING'], signal))
      .rejects.toThrow('Model response too large');
    await expect(new OpenAiPostSalesModel('fixture', 'fixture', denied).decide(['GREETING'], signal))
      .rejects.toThrow(/^Model unavailable$/);
  });
});
