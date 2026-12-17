import type { NestExpressApplication } from '@nestjs/platform-express';
import { request as httpRequest, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import request from 'supertest';
import { createApplication } from '../src/bootstrap';
import { AdmissionRepository } from '../src/admission/admission.repository';
import { ProcessRepository } from '../src/infrastructure/database/process.repository';
import { WebhookAdmissionService } from '../src/webhook/webhook-admission.service';
import { hasValidSignature } from '../src/webhook/webhook-signature';
import { validEnvironment } from './fixtures/environment';
import { signedWebhook, signatureFor, TEST_PHONE, webhookBody } from './fixtures/webhook';

describe('WhatsApp HTTP admission boundary', () => {
  const env = validEnvironment();
  const key = env['WEBHOOK_SECRET'] ?? '';
  let app: NestExpressApplication;
  let server: Server;
  let boundarySpies: jest.SpyInstance[];

  beforeAll(async () => {
    app = await createApplication(env);
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer();
  });

  afterAll(async () => { await app.close(); });

  beforeEach(() => {
    boundarySpies = [
      jest.spyOn(app.get(WebhookAdmissionService), 'receive'),
      jest.spyOn(app.get(AdmissionRepository), 'admit'),
      jest.spyOn(app.get(ProcessRepository), 'resolveCustomer'),
    ];
  });

  afterEach(() => {
    for (const spy of boundarySpies) expect(spy).not.toHaveBeenCalled();
  });

  it('rejects missing signatures and timestamps', async () => {
    const body = webhookBody();
    await request(server).post('/webhooks/whatsapp').type('json').send(body)
      .expect(401, { error: 'unauthorized' });
    await signedWebhook(server, key, body).unset('X-Webhook-Timestamp').expect(401);
  });

  it.each(['sha256=xyz', `sha256=${'0'.repeat(64)}`])('rejects invalid signatures', async (signature) => {
    await signedWebhook(server, key, webhookBody()).set('X-Webhook-Signature', signature)
      .expect(401, { error: 'unauthorized' });
  });

  it('rejects a body changed after signing even if the JSON values are equivalent', async () => {
    const body = webhookBody();
    await signedWebhook(server, key, body).send(body + '\n').expect(401);
  });

  it.each([-600, 600])('rejects timestamp with offset %i seconds', async (offset) => {
    await signedWebhook(server, key, webhookBody(), String(Math.floor(Date.now() / 1000) + offset))
      .expect(401, { error: 'unauthorized' });
  });

  it('rejects a timestamp modified within the allowed window after signing', async () => {
    const now = Math.floor(Date.now() / 1000);
    await signedWebhook(server, key, webhookBody(), String(now))
      .set('X-Webhook-Timestamp', String(now - 1)).expect(401);
  });

  it('rejects duplicate signature headers', async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = webhookBody();
    const signature = signatureFor(key, timestamp, body);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const outgoing = httpRequest({
        host: '127.0.0.1', port: address.port, path: '/webhooks/whatsapp', method: 'POST',
        headers: {
          'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
          'X-Webhook-Timestamp': timestamp, 'X-Webhook-Signature': [signature, signature],
        },
      }, (incoming) => {
        incoming.resume();
        incoming.on('end', () => { resolve(incoming.statusCode); });
        incoming.on('error', reject);
      });
      outgoing.on('error', reject);
      outgoing.end(body);
    });
    expect(status).toBe(401);
  });

  it('rejects oversized bodies and messages without reaching persistence', async () => {
    await signedWebhook(server, key, webhookBody(TEST_PHONE, 'x'.repeat(16 * 1024)))
      .expect(413, { error: 'payload_too_large' });
    await signedWebhook(server, key, webhookBody(TEST_PHONE, '😀'.repeat(2001)))
      .expect(400, { error: 'invalid_request' });
  });

  it('caps bodies streamed without Content-Length', async () => {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
    const response = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const outgoing = httpRequest({
        host: '127.0.0.1', port: address.port, path: '/webhooks/whatsapp', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
      }, (incoming) => {
        incoming.setEncoding('utf8');
        let body = '';
        incoming.on('data', (chunk: string) => { body += chunk; });
        incoming.on('end', () => { resolve({ status: incoming.statusCode, body }); });
        incoming.on('error', reject);
      });
      outgoing.on('error', reject);
      outgoing.write('x'.repeat(8192));
      outgoing.end('x'.repeat(8193));
    });
    expect(response).toEqual({ status: 413, body: '{"error":"payload_too_large"}' });
  });

  it.each(['customerId', 'cpf', 'processId', 'sender'])('rejects extra identity property %s', async (field) => {
    const body = JSON.stringify({ eventId: randomUUID(), phone: TEST_PHONE, message: 'Olá', [field]: 'other' });
    await signedWebhook(server, key, body).expect(400, { error: 'invalid_request' });
  });

  it('rejects duplicate phone keys including escaped aliases', async () => {
    const body = `{"eventId":"${randomUUID()}","phone":"+5511999990002","ph\\u006fne":"${TEST_PHONE}","message":"Olá"}`;
    await signedWebhook(server, key, body).expect(400);
  });

  it.each(['11999990001', '+0511999990001', '+55 11 abc', '+5511999990001\n'])(
    'rejects a phone without an unambiguous international format',
    async (phone) => { await signedWebhook(server, key, webhookBody(phone)).expect(400); },
  );

  it.each(['null', '[]', '{', '{"message":true}'])('rejects signed payload with invalid shape', async (body) => {
    await signedWebhook(server, key, body).expect(400);
  });

  it('rejects unsupported encodings and media types', async () => {
    await signedWebhook(server, key, webhookBody()).set('Content-Type', 'text/plain').expect(415);
    await request(server).post('/webhooks/whatsapp').type('json').set('Content-Encoding', 'gzip')
      .send(gzipSync(webhookBody())).expect(415);
  });

  it('does not log or echo secrets, messages, phones or signatures on rejected requests', async () => {
    const logs = ['info', 'log', 'warn', 'error', 'debug'] as const;
    const spies = logs.map((level) => jest.spyOn(console, level));
    const body = webhookBody(TEST_PHONE, 'sensitive-fixture-message');
    const response = await signedWebhook(server, key, body)
      .set('X-Webhook-Timestamp', '1').expect(401);
    for (const value of [TEST_PHONE, 'sensitive-fixture-message', key, 'sha256=']) {
      expect(response.text).not.toContain(value);
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('signed timestamp boundaries', () => {
  it.each([-301, -300, 0, 300, 301])('checks the inclusive five-minute boundary at %i seconds', (offset) => {
    const now = 1797420000;
    const timestamp = String(now + offset);
    const body = webhookBody();
    const key = validEnvironment()['WEBHOOK_SECRET'] ?? '';
    expect(hasValidSignature(Buffer.from(body), timestamp, signatureFor(key, timestamp, body), key, now))
      .toBe(Math.abs(offset) <= 300);
  });
});
