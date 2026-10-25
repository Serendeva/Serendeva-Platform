import type {
  DataExportStatusResponse,
  UpdateProfileInput,
  UserProfileResponse,
} from '@serendeva/types';
import { api } from '../../../core/api/client';

/** The signed-in person's own profile (`/users/me`). */
export const profileApi = {
  getExport: (signal?: AbortSignal): Promise<DataExportStatusResponse> =>
    api.get<DataExportStatusResponse>('/users/me/data-export', { signal }),
  requestExport: (): Promise<DataExportStatusResponse> =>
    api.post<DataExportStatusResponse>('/users/me/data-export'),
  get: (signal?: AbortSignal): Promise<UserProfileResponse> =>
    api.get<UserProfileResponse>('/users/me', { signal }),

  /** Partial: only what is sent changes. A `skinTone` of null clears it. */
  update: (input: UpdateProfileInput): Promise<UserProfileResponse> =>
    api.patch<UserProfileResponse>('/users/me', input),
};
