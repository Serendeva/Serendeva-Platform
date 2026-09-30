import { AVATAR_STATUS, GARMENT_STATUS } from '@serendeva/types';
import { describe, expect, it } from 'vitest';
import { AVATAR_NOT_CREATED, avatarStatusLabel, garmentStatusLabel } from './status-labels';

describe('garmentStatusLabel', () => {
  it('turns every garment status into a label and tone, never the raw enum', () => {
    expect(garmentStatusLabel(GARMENT_STATUS.READY)).toEqual({ label: 'Ready', tone: 'success' });
    expect(garmentStatusLabel(GARMENT_STATUS.PROCESSING)).toEqual({
      label: 'Processing',
      tone: 'neutral',
    });
    expect(garmentStatusLabel(GARMENT_STATUS.UPLOADING)).toEqual({
      label: 'Uploading',
      tone: 'neutral',
    });
    expect(garmentStatusLabel(GARMENT_STATUS.FAILED)).toEqual({ label: 'Failed', tone: 'danger' });
  });
});

describe('avatarStatusLabel', () => {
  it('labels every avatar status', () => {
    expect(avatarStatusLabel(AVATAR_STATUS.READY)).toEqual({ label: 'Ready', tone: 'success' });
    expect(avatarStatusLabel(AVATAR_STATUS.PENDING)).toEqual({ label: 'Waiting', tone: 'neutral' });
    expect(avatarStatusLabel(AVATAR_STATUS.GENERATING)).toEqual({
      label: 'Processing',
      tone: 'neutral',
    });
    expect(avatarStatusLabel(AVATAR_STATUS.FAILED)).toEqual({ label: 'Failed', tone: 'danger' });
  });

  it('has a label for an avatar that does not exist yet', () => {
    expect(AVATAR_NOT_CREATED).toEqual({ label: 'Not created', tone: 'neutral' });
  });
});
