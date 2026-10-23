import { updateProfileSchema, type UpdateProfileInput } from '@serendeva/types';

/** What the edit form holds: names as typed, and the chosen skin tone (null = not set). */
export interface ProfileDraft {
  readonly firstName: string;
  readonly lastName: string;
  readonly skinTone: string | null;
}

export type ProfileErrors = Partial<Record<'firstName' | 'lastName', string>>;

/** Hex colours compare without regard to case: the API may hand one back in either. */
export function sameTone(a: string | null, b: string | null): boolean {
  return (a ?? null)?.toLowerCase() === (b ?? null)?.toLowerCase();
}

/** Only what differs from the saved profile, names trimmed: the body of the partial `PATCH`. */
export function changesFrom(
  draft: ProfileDraft,
  saved: ProfileDraft,
): UpdateProfileInput {
  const firstName = draft.firstName.trim();
  const lastName = draft.lastName.trim();
  return {
    ...(firstName !== saved.firstName && { firstName }),
    ...(lastName !== saved.lastName && { lastName }),
    ...(!sameTone(draft.skinTone, saved.skinTone) && {
      skinTone: draft.skinTone,
    }),
  };
}

const NAME_LABELS = { firstName: 'first', lastName: 'last' } as const;

/** One line per name that the shared rule (1 to 80 characters once trimmed) would refuse. */
export function nameErrors(draft: ProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {};
  const result = updateProfileSchema
    .pick({ firstName: true, lastName: true })
    .safeParse({
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
    });
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (field !== 'firstName' && field !== 'lastName') continue;
    errors[field] ??=
      issue.code === 'too_big'
        ? 'Use 80 characters or fewer.'
        : `Enter your ${NAME_LABELS[field]} name.`;
  }
  return errors;
}
