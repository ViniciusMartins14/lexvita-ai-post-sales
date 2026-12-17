import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { ServerResponse } from 'node:http';

const publicCodes: Readonly<Partial<Record<number, string>>> = {
  400: 'invalid_request',
  401: 'unauthorized',
  404: 'not_found',
  409: 'replay',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
  503: 'unavailable',
};

function parserStatus(error: unknown): number {
  if (!(error instanceof Error) || !('type' in error)) return 500;
  switch (error.type) {
    case 'entity.too.large': return 413;
    case 'encoding.unsupported':
    case 'charset.unsupported': return 415;
    case 'request.aborted':
    case 'request.size.invalid': return 400;
    default: return 500;
  }
}

@Catch()
export class PublicHttpErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    if (response.destroyed) return;
    if (response.headersSent) {
      response.end();
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : parserStatus(error);
    const code = publicCodes[status];
    response.statusCode = code ? status : 500;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({ error: code ?? 'internal_error' }));
  }
}
