/** One of the colours a person can mark as one to avoid (`#RRGGBB`, upper-case: the form the API stores). */
export interface SwatchColour {
  readonly name: string;
  readonly hex: string;
}

/**
 * The colours offered for "Colours to avoid". Like `SKIN_TONES` they are a person's own choice, not
 * chrome (DESIGN_SYSTEM.md §3.4), so they do not change with the theme and stay out of `Colours`.
 * Twelve, the most the API keeps in that list, in the plain words people use for clothes.
 */
export const SWATCH_COLOURS: readonly SwatchColour[] = [
  { name: 'Black', hex: '#1C1C1C' },
  { name: 'Grey', hex: '#8A8A8A' },
  { name: 'White', hex: '#F2F0EB' },
  { name: 'Beige', hex: '#D8C3A5' },
  { name: 'Brown', hex: '#6B4A2F' },
  { name: 'Red', hex: '#C0392B' },
  { name: 'Orange', hex: '#E4572E' },
  { name: 'Yellow', hex: '#E8C547' },
  { name: 'Green', hex: '#3E8E5A' },
  { name: 'Blue', hex: '#2F6DB5' },
  { name: 'Purple', hex: '#7B4FA3' },
  { name: 'Pink', hex: '#E88DB0' },
];
