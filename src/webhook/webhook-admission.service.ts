import type { AdmissionRepository } from '../admission/admission.repository';
import { digestValue } from '../infrastructure/database/digests';
import type { ProcessRepository } from '../infrastructure/database/process.repository';
import type { AuditRepository } from '../infrastructure/database/audit.repository';
import type { CustomerContext } from '../post-sales/domain/customer-context';
import type { WebhookPayload } from './webhook-payload';

type WebhookAdmission =
  | { readonly status: 'accepted'; readonly customer: CustomerContext | null }
  | { readonly status: 'replay' | 'rate_limited' | 'unavailable' };

export class WebhookAdmissionService {
  constructor(
    private readonly admission: AdmissionRepository,
    private readonly processes: ProcessRepository,
    private readonly digestKey: string,
    private readonly audit: AuditRepository,
  ) {}

  async receive(payload: WebhookPayload, rawBody: Buffer): Promise<WebhookAdmission> {
    const started = Date.now();
    try {
      const status = await this.admission.admit({
        eventId: payload.eventId,
        subjectDigest: digestValue(this.digestKey, 'phone', payload.phone),
        payloadDigest: digestValue(this.digestKey, 'payload', rawBody),
      });
      if (status !== 'admitted') return { status };

      const customer = await this.processes.resolveCustomer(payload.phone);
      if (!customer) {
        await this.audit.append({
          eventId: payload.eventId, action: 'ADMISSION', decision: 'REFUSED',
          messageDigest: digestValue(this.digestKey, 'message', payload.message),
          messageLength: [...payload.message].length, durationMs: Math.min(60000, Math.max(0, Date.now() - started)),
        });
      }
      return { status: 'accepted', customer };
    } catch {
      return { status: 'unavailable' };
    }
  }
}
