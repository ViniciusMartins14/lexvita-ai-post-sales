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
import { POST_SALES_MODEL, type PostSalesModel } from './post-sales/model';
import { OfflinePostSalesModel } from './post-sales/offline-model';
import { OpenAiPostSalesModel } from './post-sales/openai-model';
import { PostSalesService } from './post-sales/post-sales.service';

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
        { provide: WebhookAdmissionService, inject: [AdmissionRepository, ProcessRepository, AuditRepository],
          useFactory: (admission: AdmissionRepository, processes: ProcessRepository, audit: AuditRepository): WebhookAdmissionService =>
            new WebhookAdmissionService(admission, processes, config.auditSecret, audit) },
        { provide: POST_SALES_MODEL, useFactory: (): PostSalesModel => {
          if (config.modelProvider === 'fake') return new OfflinePostSalesModel();
          if (!config.modelApiKey || !config.modelName) throw new Error('Missing model configuration');
          return new OpenAiPostSalesModel(config.modelApiKey, config.modelName);
        } },
        { provide: PostSalesService, inject: [POST_SALES_MODEL, ProcessRepository, AuditRepository],
          useFactory: (model: PostSalesModel, processes: ProcessRepository, audit: AuditRepository): PostSalesService =>
            new PostSalesService(model, processes, audit, config.auditSecret, [
              config.webhookSecret, config.auditSecret, config.modelApiKey ?? '',
              config.databaseUrl, decodeURIComponent(new URL(config.databaseUrl).password),
            ]) },
      ],
      exports: [APP_CONFIG, DatabaseService, ProcessRepository, AdmissionRepository, AuditRepository],
    };
  }
}
