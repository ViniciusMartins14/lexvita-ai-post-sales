import type { OnModuleDestroy } from '@nestjs/common';
import { createPrismaClient } from './prisma-client';

export class DatabaseService implements OnModuleDestroy {
  readonly client: ReturnType<typeof createPrismaClient>;

  constructor(databaseUrl: string) {
    this.client = createPrismaClient(databaseUrl);
  }

  async connect(): Promise<void> {
    await this.client.$connect();
    await this.client.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
