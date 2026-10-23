import { z } from 'zod';
import { GARMENT_STYLE, type GarmentStyle } from './enums';

/**
 * Style preferences: the two `UserPreference` keys the recommender reads (CONTRACTS_AND_EVENTS.md 3.7).
 * The API writes them and snapshots them through the schemas below, so a stored value is always one
 * the reader accepts.
 */
export const PREFERENCE_KEY = {
  PREFERRED_STYLES: 'preferred_styles',
  DISLIKED_COLORS: 'disliked_colors',
} as const;
export type PreferenceKey = (typeof PREFERENCE_KEY)[keyof typeof PREFERENCE_KEY];

export const MAX_PREFERRED_STYLES = 8;
export const MAX_DISLIKED_COLORS = 12;

const hasNoDuplicates = (values: readonly string[]): boolean =>
  new Set(values).size === values.length;

/** `#RRGGBB` in any case, stored and sent upper-case so "#ff0000" and "#FF0000" are one colour. */
const dislikedColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'must be a #RRGGBB hex color')
  .transform((value) => value.toUpperCase());

export const preferredStylesSchema = z
  .array(z.nativeEnum(GARMENT_STYLE))
  .max(MAX_PREFERRED_STYLES)
  .refine(hasNoDuplicates, { message: 'styles must be unique' });

export const dislikedColorsSchema = z
  .array(dislikedColorSchema)
  .max(MAX_DISLIKED_COLORS)
  .refine(hasNoDuplicates, { message: 'colors must be unique' });

/**
 * `PUT /users/me/preferences` body. A partial replace: a list that is present replaces the stored one
 * wholesale (an empty list clears it), a list that is absent stays as it is.
 */
export const updatePreferencesSchema = z
  .object({
    preferredStyles: preferredStylesSchema.optional(),
    dislikedColors: dislikedColorsSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((list) => list !== undefined), {
    message: 'at least one preference list is required',
  });
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

/** `GET`/`PUT /users/me/preferences` response; no stored row means empty lists and `updatedAt: null`. */
export interface PreferencesResponse {
  readonly preferredStyles: GarmentStyle[];
  readonly dislikedColors: string[];
  readonly updatedAt: string | null;
}

/** What the recommender's snapshot carries; a list nobody set is left out. */
export interface SnapshotPreferences {
  readonly preferredStyles?: GarmentStyle[];
  readonly dislikedColors?: string[];
}

/**
 * The ONE reader of stored preference values (the API's GET and the recommender's snapshot both use
 * it). A value that is missing or not in the stored shape is left out rather than thrown on or
 * forwarded as-is, so a bad row can never break a recommendation run.
 */
export function parsePreferenceValues(values: {
  readonly preferredStyles?: unknown;
  readonly dislikedColors?: unknown;
}): SnapshotPreferences {
  const styles = preferredStylesSchema.safeParse(values.preferredStyles);
  const colors = dislikedColorsSchema.safeParse(values.dislikedColors);
  return {
    ...(styles.success ? { preferredStyles: styles.data } : {}),
    ...(colors.success ? { dislikedColors: colors.data } : {}),
  };
}

/** Rows of the `UserPreference` table in, snapshot names out; keys other than the two known ones are ignored. */
export function parseStoredPreferences(
  rows: ReadonlyArray<{ readonly key: string; readonly value: unknown }>,
): SnapshotPreferences {
  const valueOf = (key: PreferenceKey): unknown => rows.find((row) => row.key === key)?.value;
  return parsePreferenceValues({
    preferredStyles: valueOf(PREFERENCE_KEY.PREFERRED_STYLES),
    dislikedColors: valueOf(PREFERENCE_KEY.DISLIKED_COLORS),
  });
}
