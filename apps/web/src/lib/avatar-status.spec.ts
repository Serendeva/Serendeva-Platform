import { ApiClientError } from '@serendeva/api-client';
import { AVATAR_STATUS, type AvatarResponse } from '@serendeva/types';
import { describe, expect, it } from 'vitest';
import { avatarStatusView, type AvatarStatusQuery } from './avatar-status';

function query(overrides: Partial<AvatarStatusQuery>): AvatarStatusQuery {
  return { status: 'pending', fetchStatus: 'fetching', data: undefined, error: null, ...overrides };
}

describe('avatarStatusView', () => {
  it('is loading, then offline when paused', () => {
    expect(avatarStatusView(query({}))).toEqual({ kind: 'loading' });
    expect(avatarStatusView(query({ fetchStatus: 'paused' }))).toEqual({ kind: 'offline' });
  });

  it('shows "Not created" for AVATAR_NOT_FOUND, not an error', () => {
    const error = new ApiClientError('AVATAR_NOT_FOUND', 'x', 404);

    expect(avatarStatusView(query({ status: 'error', fetchStatus: 'idle', error }))).toEqual({
      kind: 'status',
      label: 'Not created',
      tone: 'neutral',
    });
  });

  it('keeps any other failure an error, so a 500 never reads "Not created"', () => {
    const error = new ApiClientError('INTERNAL_ERROR', 'x', 500);

    expect(avatarStatusView(query({ status: 'error', fetchStatus: 'idle', error }))).toEqual({
      kind: 'error',
      error,
    });
    const network = new TypeError('Failed to fetch');
    expect(
      avatarStatusView(query({ status: 'error', fetchStatus: 'idle', error: network })).kind,
    ).toBe('error');
  });

  it('labels the avatar when it exists', () => {
    const data: AvatarResponse = {
      id: 'a1',
      status: AVATAR_STATUS.READY,
      meshUrl: null,
      thumbnailUrl: null,
      polyCount: null,
      processedAt: null,
    };

    expect(avatarStatusView(query({ status: 'success', fetchStatus: 'idle', data }))).toEqual({
      kind: 'status',
      label: 'Ready',
      tone: 'success',
    });
  });
});
