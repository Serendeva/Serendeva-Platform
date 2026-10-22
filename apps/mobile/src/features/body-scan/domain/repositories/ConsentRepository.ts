import type { BodyDataConsentResponse } from '@serendeva/types';
import type { Account } from '../entities/BodyDataConsent';

export interface ConsentRepository {
  /** The signed-in person's account, including whether body data is allowed. */
  getAccount(signal?: AbortSignal): Promise<Account>;
  /** Grants or withdraws consent; idempotent on the server. */
  setConsent(granted: boolean): Promise<BodyDataConsentResponse>;
}
