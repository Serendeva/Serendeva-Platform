import { ApiClientError } from '@serendeva/api-client';
import type { AvatarResponse } from '@serendeva/types';
import { AVATAR_NOT_CREATED, avatarStatusLabel, type StatusLabel } from './status-labels';

export interface AvatarStatusQuery {
  readonly status: 'pending' | 'error' | 'success';
  readonly fetchStatus: 'fetching' | 'paused' | 'idle';
  readonly data: AvatarResponse | undefined;
  readonly error: unknown;
}

export type AvatarStatusView =
  | { readonly kind: 'loading' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'error'; readonly error: unknown }
  | ({ readonly kind: 'status' } & StatusLabel);

/** Only `AVATAR_NOT_FOUND` means "Not created"; any other failure stays an error. */
export function avatarStatusView(query: AvatarStatusQuery): AvatarStatusView {
  if (query.data) return { kind: 'status', ...avatarStatusLabel(query.data.status) };

  if (query.status === 'error') {
    if (query.error instanceof ApiClientError && query.error.code === 'AVATAR_NOT_FOUND') {
      return { kind: 'status', ...AVATAR_NOT_CREATED };
    }
    return { kind: 'error', error: query.error };
  }

  return query.fetchStatus === 'paused' ? { kind: 'offline' } : { kind: 'loading' };
}
