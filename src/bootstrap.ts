import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { APP_CONFIG, AppModule } from './app.module';
import { type AppConfig, loadConfig } from './config/environment';

export async function createApplication(
  env: Readonly<Record<string, string | undefined>>,
): Promise<NestExpressApplication> {
  // Validate before constructing Nest or opening sockets. No secrets enter framework logs.
  const config = loadConfig(env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    logger: false,
    abortOnError: false,
  });
  app.disable('x-powered-by');
  return app;
}

export async function bootstrap(): Promise<void> {
  const app = await createApplication(process.env);
  const config = app.get<AppConfig>(APP_CONFIG);
  app.enableShutdownHooks();
  try {
    await app.listen(config.port, config.host);
  } catch (error: unknown) {
    await app.close();
    throw error;
  }
}
