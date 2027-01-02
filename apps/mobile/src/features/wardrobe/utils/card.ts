import type { GarmentCardProps } from '../../../design-system';
import type { Garment } from '../types';
import {
  categoryLabel,
  garmentName,
  STATUS_LABELS,
  wearSummary,
} from './labels';

/** What the kit's `GarmentCard` shows for one garment, apart from its picture and its tap. */
export function garmentCardProps(
  garment: Garment,
): Pick<
  GarmentCardProps,
  'name' | 'meta' | 'status' | 'isFavorite' | 'detail'
> {
  const status = STATUS_LABELS[garment.status];
  return {
    name: garmentName(garment),
    meta: categoryLabel(garment.category),
    // Anything not ready is flagged: failed in the error tone, the rest as work in progress.
    status: status
      ? {
          label: status,
          tone: garment.status === 'FAILED' ? 'error' : 'neutral',
        }
      : null,
    isFavorite: garment.isFavorite,
    detail: wearSummary(garment.wearCount),
  };
}
