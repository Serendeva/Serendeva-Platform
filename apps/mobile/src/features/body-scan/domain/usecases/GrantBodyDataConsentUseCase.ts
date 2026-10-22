import type { BodyDataConsentResponse } from '@serendeva/types';
import type { ConsentRepository } from '../repositories/ConsentRepository';

/** Records that the person allows their body data to be used to make an avatar. */
export class GrantBodyDataConsentUseCase {
  constructor(private readonly repository: ConsentRepository) {}

  execute(): Promise<BodyDataConsentResponse> {
    return this.repository.setConsent(true);
  }
}
