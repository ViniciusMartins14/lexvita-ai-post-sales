import { Module, type DynamicModule } from '@nestjs/common';
import type { AppConfig } from './config/environment';
import { HealthController } from './health.controller';
import { DatabaseService } from './infrastructure/database/database.service';
import { ProcessRepository } from './infrastructure/database/process.repository';
import { AdmissionRepository } from './admission/admission.repository';
import { AuditRepository } from './infrastructure/database/audit.repository';

import { APP_CONFIG } from './config/config-token';
import { WhatsAppController } from './webhook/whatsapp.controller';
import { WebhookAdmissionService } from './webhook/webhook-admission.service';

@Module({ controllers: [HealthController, WhatsAppController] })
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: DatabaseService, useFactory: (): DatabaseService => new DatabaseService(config.databaseUrl) },
        { provide: ProcessRepository, inject: [DatabaseService],
          useFactory: (db: DatabaseService): ProcessRepository => new ProcessRepository(db.client, config.auditSecret) },
        { provide: AdmissionRepository, inject: [DatabaseService],
          useFactory: (db: DatabaseService): AdmissionRepository => new AdmissionRepository(db.client) },
        { provide: AuditRepository, inject: [DatabaseService],
          useFactory: (db: DatabaseService): AuditRepository => new AuditRepository(db.client) },
        { provide: WebhookAdmissionService, inject: [AdmissionRepository, ProcessRepository],
          useFactory: (admission: AdmissionRepository, processes: ProcessRepository): WebhookAdmissionService =>
            new WebhookAdmissionService(admission, processes, config.auditSecret) },
      ],
      exports: [APP_CONFIG, DatabaseService, ProcessRepository, AdmissionRepository, AuditRepository],
    };
  }
}
