import type { GarmentCategory, GarmentStyle } from '@serendeva/types';
import type { Garment, GarmentChanges } from '../types';

/** The API's limit on a garment's name, counted after trimming. */
export const NAME_MAX = 120;

/** What the edit form holds: the name as typed (empty = none), and the chosen category and style. */
export interface GarmentDraft {
  readonly name: string;
  readonly category: GarmentCategory | null;
  readonly style: GarmentStyle | null;
}

export function draftOf(
  garment: Pick<Garment, 'name' | 'category' | 'style'>,
): GarmentDraft {
  return {
    name: garment.name ?? '',
    category: garment.category,
    style: garment.style,
  };
}

/** The name a person can see: trimmed, so stray spaces are never a difference. */
const nameOf = (draft: Pick<GarmentDraft, 'name'>): string => draft.name.trim();

/**
 * Only what differs from the saved item: the body of the partial `PATCH`. Nothing the API
 * would refuse is ever included: a name cannot be emptied, a category or style cannot be
 * cleared, so a draft with none of them sends nothing for that field.
 */
export function garmentChanges(
  draft: GarmentDraft,
  saved: GarmentDraft,
): GarmentChanges {
  const name = nameOf(draft);
  return {
    ...(name !== '' && name !== nameOf(saved) && { name }),
    ...(draft.category !== null &&
      draft.category !== saved.category && { category: draft.category }),
    ...(draft.style !== null &&
      draft.style !== saved.style && { style: draft.style }),
  };
}

/** Why the name cannot be saved, in a sentence; undefined when it can. */
export function nameProblem(
  draft: GarmentDraft,
  saved: GarmentDraft,
): string | undefined {
  const name = nameOf(draft);
  if (name.length > NAME_MAX) {
    return `Keep the name under ${NAME_MAX} characters.`;
  }
  if (name === '' && nameOf(saved) !== '') {
    return 'A name can’t be removed, only changed.';
  }
  return undefined;
}
