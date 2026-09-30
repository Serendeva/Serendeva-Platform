import type { AvatarStatus, GarmentStatus } from '@serendeva/types';
import type { BadgeTone } from '@/components/ui/badge';

export interface StatusLabel {
  readonly label: string;
  readonly tone: BadgeTone;
}

const GARMENT_LABELS: Readonly<Record<GarmentStatus, StatusLabel>> = {
  UPLOADING: { label: 'Uploading', tone: 'neutral' },
  PROCESSING: { label: 'Processing', tone: 'neutral' },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

const AVATAR_LABELS: Readonly<Record<AvatarStatus, StatusLabel>> = {
  PENDING: { label: 'Waiting', tone: 'neutral' },
  GENERATING: { label: 'Processing', tone: 'neutral' },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

/** Shown when the user has no avatar yet (`AVATAR_NOT_FOUND`); not an API status. */
export const AVATAR_NOT_CREATED: StatusLabel = { label: 'Not created', tone: 'neutral' };

export function garmentStatusLabel(status: GarmentStatus): StatusLabel {
  return GARMENT_LABELS[status];
}

export function avatarStatusLabel(status: AvatarStatus): StatusLabel {
  return AVATAR_LABELS[status];
}
