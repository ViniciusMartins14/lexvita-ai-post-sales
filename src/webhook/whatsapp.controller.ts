import {
  Body, Controller, HttpCode, HttpException, Inject, Post, Req,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import type { AppConfig } from '../config/environment';
import { APP_CONFIG } from '../config/config-token';
import { PostSalesService } from '../post-sales/post-sales.service';
import { WebhookAdmissionService } from './webhook-admission.service';
import { parseWebhookPayload } from './webhook-payload';
import { hasValidSignature } from './webhook-signature';

function singleHeader(request: IncomingMessage, name: string): string | undefined {
  const values = request.headersDistinct[name];
  return values?.length === 1 ? values[0] : undefined;
}

@Controller('webhooks')
export class WhatsAppController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly admission: WebhookAdmissionService,
    private readonly postSales: PostSalesService,
  ) {}

  @Post('whatsapp')
  @HttpCode(202)
  async receive(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ): Promise<{ status: 'accepted'; message?: string }> {
    const contentType = singleHeader(request, 'content-type');
    if (!contentType || !/^application\/json(?: *; *charset *= *(?:utf-8|"utf-8"))?$/i.test(contentType)) {
      throw new HttpException('unsupported_media_type', 415);
    }
    const rawBody = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
    if (!hasValidSignature(
      rawBody,
      singleHeader(request, 'x-webhook-timestamp'),
      singleHeader(request, 'x-webhook-signature'),
      this.config.webhookSecret,
    )) throw new HttpException('unauthorized', 401);

    const payload = parseWebhookPayload(rawBody);
    if (!payload) throw new HttpException('invalid_request', 400);

    const result = await this.admission.receive(payload, rawBody);
    switch (result.status) {
      case 'accepted': {
        if (!result.customer) return { status: 'accepted' };
        try {
          const message = await this.postSales.reply(payload.eventId, result.customer, payload.message);
          return { status: 'accepted', message };
        } catch {
          throw new HttpException('unavailable', 503);
        }
      }
      case 'replay': throw new HttpException('replay', 409);
      case 'rate_limited': throw new HttpException('rate_limited', 429);
      case 'unavailable': throw new HttpException('unavailable', 503);
    }
  }
}
