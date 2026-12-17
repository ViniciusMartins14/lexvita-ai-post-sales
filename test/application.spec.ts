import type { NestExpressApplication } from '@nestjs/platform-express';
import { type Server } from 'node:http';
import request from 'supertest';
import { createApplication } from '../src/bootstrap';
import { validEnvironment } from './fixtures/environment';

describe('application initialization', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApplication(validEnvironment());
    await app.init();
  });

  afterAll(async () => { await app.close(); });

  it('serves liveness without exposing configuration or claiming readiness', async () => {
    const server: Server = app.getHttpServer();
    const response = await request(server).get('/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('rejects an unsigned webhook at the HTTP entry point', async () => {
    const server: Server = app.getHttpServer();
    await request(server).post('/webhooks/whatsapp').send({}).expect(401, { error: 'unauthorized' });
  });

  it('rejects invalid configuration before constructing an application', async () => {
    await expect(createApplication({})).rejects.toThrow('Invalid configuration');
  });
});
