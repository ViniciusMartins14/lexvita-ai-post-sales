import type { AdmissionRepository } from '../admission/admission.repository';
import { digestValue } from '../infrastructure/database/digests';
import type { ProcessRepository } from '../infrastructure/database/process.repository';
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
  ) {}

  async receive(payload: WebhookPayload, rawBody: Buffer): Promise<WebhookAdmission> {
    try {
      const status = await this.admission.admit({
        eventId: payload.eventId,
        subjectDigest: digestValue(this.digestKey, 'phone', payload.phone),
        payloadDigest: digestValue(this.digestKey, 'payload', rawBody),
      });
      if (status !== 'admitted') return { status };

      const customer = await this.processes.resolveCustomer(payload.phone);
      return { status: 'accepted', customer };
    } catch {
      return { status: 'unavailable' };
    }
  }
}
