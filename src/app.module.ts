import { Module, type DynamicModule } from '@nestjs/common';
import type { AppConfig } from './config/environment';
import { HealthController } from './health.controller';

export const APP_CONFIG = Symbol('APP_CONFIG');

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}
