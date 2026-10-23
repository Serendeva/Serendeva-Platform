import {
  MAX_DISLIKED_COLORS,
  MAX_PREFERRED_STYLES,
  type GarmentStyle,
  type PreferencesResponse,
  type UpdatePreferencesInput,
} from '@serendeva/types';
import { STYLE_LABELS } from '../../wardrobe';

/** What the picker holds: the styles in the order they were chosen, and the colours as `#RRGGBB`. */
export interface PreferencesDraft {
  readonly styles: readonly GarmentStyle[];
  readonly colours: readonly string[];
}

export function draftFrom(saved: PreferencesResponse): PreferencesDraft {
  return { styles: saved.preferredStyles, colours: saved.dislikedColors };
}

/** Hex colours compare without regard to case: the API stores upper-case, but accepts either. */
export function sameColour(a: string, b: string): boolean {
  return a.toUpperCase() === b.toUpperCase();
}

/**
 * Chooses or unchooses a style. A new choice goes last (the order is the ranking the API keeps);
 * past the limit nothing is added, and the same list is returned.
 */
export function toggleStyle(
  styles: readonly GarmentStyle[],
  style: GarmentStyle,
): readonly GarmentStyle[] {
  if (styles.includes(style)) return styles.filter(item => item !== style);
  return styles.length >= MAX_PREFERRED_STYLES ? styles : [...styles, style];
}

/** Chooses or unchooses a colour to avoid; kept upper-case, and the same list past the limit. */
export function toggleColour(
  colours: readonly string[],
  hex: string,
): readonly string[] {
  if (colours.some(colour => sameColour(colour, hex))) {
    return colours.filter(colour => !sameColour(colour, hex));
  }
  return colours.length >= MAX_DISLIKED_COLORS
    ? colours
    : [...colours, hex.toUpperCase()];
}

function sameStyles(
  a: readonly GarmentStyle[],
  b: readonly GarmentStyle[],
): boolean {
  return a.length === b.length && a.every((style, index) => style === b[index]);
}

/** Colours are a set: a new order says nothing new, and a change starts a new run of suggestions. */
function sameColours(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every(x => b.some(y => sameColour(x, y)));
}

/**
 * The body of the partial `PUT`: only the lists that differ from what is saved, each whole (a sent
 * list replaces the stored one; an empty one clears it). Empty = nothing to send.
 */
export function changesFrom(
  draft: PreferencesDraft,
  saved: PreferencesResponse,
): UpdatePreferencesInput {
  return {
    ...(!sameStyles(draft.styles, saved.preferredStyles) && {
      preferredStyles: [...draft.styles],
    }),
    ...(!sameColours(draft.colours, saved.dislikedColors) && {
      dislikedColors: draft.colours.map(colour => colour.toUpperCase()),
    }),
  };
}

const SHOWN_STYLES = 2;

/** The short value for the Profile row: the first styles, or the colours when there are no styles. */
export function summarize(
  saved: Pick<PreferencesResponse, 'preferredStyles' | 'dislikedColors'>,
): string {
  const { preferredStyles: styles, dislikedColors: colours } = saved;
  if (styles.length > 0) {
    const names = styles
      .slice(0, SHOWN_STYLES)
      .map(style => STYLE_LABELS[style]);
    const more = styles.length - SHOWN_STYLES;
    return more > 0 ? `${names.join(', ')} +${more}` : names.join(', ');
  }
  if (colours.length > 0) {
    return `${colours.length} ${colours.length === 1 ? 'colour' : 'colours'} to avoid`;
  }
  return 'Not set';
}
