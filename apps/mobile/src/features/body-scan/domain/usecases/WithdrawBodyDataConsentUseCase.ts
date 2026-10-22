import type { BodyDataConsentResponse } from '@serendeva/types';
import type { ConsentRepository } from '../repositories/ConsentRepository';

/**
 * Withdraws consent. Existing measurements are kept and the avatar stays viewable and
 * deletable; only new body-data writes are blocked until the person allows it again.
 */
export class WithdrawBodyDataConsentUseCase {
  constructor(private readonly repository: ConsentRepository) {}

  execute(): Promise<BodyDataConsentResponse> {
    return this.repository.setConsent(false);
  }
}
