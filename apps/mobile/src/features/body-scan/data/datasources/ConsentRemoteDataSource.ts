import {
  setBodyDataConsentSchema,
  type BodyDataConsentResponse,
  type UserProfileResponse,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';

/** Profile and consent endpoints (API_DESIGN.md §3). */
export class ConsentRemoteDataSource {
  getAccount(signal?: AbortSignal): Promise<UserProfileResponse> {
    return api.get<UserProfileResponse>('/users/me', { signal });
  }

  setConsent(granted: boolean): Promise<BodyDataConsentResponse> {
    // Validated against the shared schema, so the body is exactly what the API accepts.
    const body = setBodyDataConsentSchema.parse({ granted });
    return api.put<BodyDataConsentResponse>(
      '/users/me/consents/body-data',
      body,
    );
  }
}
