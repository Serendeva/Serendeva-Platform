import type {
  PreferencesResponse,
  UpdatePreferencesInput,
} from '@serendeva/types';
import { api } from '../../../core/api/client';

/** The signed-in person's style preferences (`/users/me/preferences`). */
export const preferencesApi = {
  get: (signal?: AbortSignal): Promise<PreferencesResponse> =>
    api.get<PreferencesResponse>('/users/me/preferences', { signal }),

  /** Partial: a list that is sent replaces the stored one (empty clears it); one left out stays. */
  update: (input: UpdatePreferencesInput): Promise<PreferencesResponse> =>
    api.put<PreferencesResponse>('/users/me/preferences', input),
};
