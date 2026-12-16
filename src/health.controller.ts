import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  getHealth(): { status: 'ok' } {
    // Liveness only: does not claim database or provider readiness.
    return { status: 'ok' };
  }
}
