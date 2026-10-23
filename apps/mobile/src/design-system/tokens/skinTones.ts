/** One of the skin tones the profile offers (`#RRGGBB`, the form the API stores). */
export interface SkinTone {
  readonly name: string;
  readonly hex: string;
}

/**
 * The tones a person picks from to colour-match their avatar and suggestions. They are a person's
 * own colour, not chrome (DESIGN_SYSTEM.md §7.4: swatches are user data), so they do not change
 * with the theme and stay out of `Colours`. Names are plain descriptions, light to deep.
 */
export const SKIN_TONES: readonly SkinTone[] = [
  { name: 'Porcelain', hex: '#F3DFD0' },
  { name: 'Fair', hex: '#E8C4A8' },
  { name: 'Light', hex: '#D9A67D' },
  { name: 'Medium', hex: '#C68642' },
  { name: 'Tan', hex: '#A6693A' },
  { name: 'Brown', hex: '#7F4F2B' },
  { name: 'Deep', hex: '#5A3820' },
  { name: 'Ebony', hex: '#3A2416' },
];
