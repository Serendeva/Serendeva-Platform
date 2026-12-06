/**
 * Colour tokens — "Ivory & Ink" with a champagne accent (AGENTS/DESIGN_SYSTEM.md §3.1).
 * Values are CSS-and-React-Native safe: `#RRGGBB` or comma-syntax `rgba()`.
 * The contrast rules in `../contrast/contrast-rules.ts` fail the build if a pair drops below its floor.
 */

export const COLOUR_NAMES = [
  'bg',
  'surface',
  'surfaceMuted',
  'border',
  'borderStrong',
  'text',
  'textSecondary',
  'textTertiary',
  'accent',
  'accentText',
  'primary',
  'onPrimary',
  'inverse',
  'onInverse',
  'onInverseMuted',
  'chipFill',
  'glass',
  'glassBorder',
  'nav',
  'success',
  'successTint',
  'warning',
  'warningTint',
  'danger',
  'dangerTint',
  'overlay',
] as const;

export type ColourName = (typeof COLOUR_NAMES)[number];

export type ColourTokens = Readonly<Record<ColourName, string>>;

export const lightColours: ColourTokens = {
  bg: '#FAF9F5',
  surface: '#FFFFFF',
  surfaceMuted: '#EEEEEA',
  /** Decorative hairline only. Control boundaries use `borderStrong`. */
  border: 'rgba(196, 199, 199, 0.2)',
  borderStrong: '#7C7C78',
  text: '#000000',
  textSecondary: '#5E5E5B',
  textTertiary: '#6B6B67',
  /** Champagne: fills and decoration. Never text or a boundary on a light surface (1.6:1). */
  accent: '#D6C4AA',
  /** Champagne that can be read on light surfaces. */
  accentText: '#7F6A47',
  primary: '#000000',
  onPrimary: '#FFFFFF',
  inverse: '#000000',
  onInverse: '#FFFFFF',
  onInverseMuted: '#A3A39F',
  chipFill: 'rgba(0, 0, 0, 0.1)',
  glass: 'rgba(255, 255, 255, 0.6)',
  glassBorder: 'rgba(255, 255, 255, 0.4)',
  /** `bg` at 80 %, for the sticky bar that blurs what scrolls beneath it. */
  nav: 'rgba(250, 249, 245, 0.8)',
  success: '#1F6B46',
  successTint: 'rgba(31, 107, 70, 0.12)',
  warning: '#8A5A0B',
  warningTint: 'rgba(138, 90, 11, 0.12)',
  danger: '#B3261E',
  dangerTint: 'rgba(179, 38, 30, 0.1)',
  overlay: 'rgba(0, 0, 0, 0.48)',
};

export const darkColours: ColourTokens = {
  bg: '#141311',
  surface: '#1D1C1A',
  surfaceMuted: '#262522',
  border: 'rgba(196, 199, 199, 0.14)',
  borderStrong: '#8A8A85',
  text: '#F5F3EE',
  textSecondary: '#A8A8A4',
  textTertiary: '#8F8F8A',
  accent: '#D6C4AA',
  accentText: '#D6C4AA',
  primary: '#F5F3EE',
  onPrimary: '#141311',
  inverse: '#000000',
  onInverse: '#FFFFFF',
  onInverseMuted: '#A3A39F',
  chipFill: 'rgba(255, 255, 255, 0.12)',
  glass: 'rgba(29, 28, 26, 0.6)',
  glassBorder: 'rgba(255, 255, 255, 0.1)',
  nav: 'rgba(20, 19, 17, 0.8)',
  success: '#6FC29A',
  /** Dark tints are derived from the dark status colours at the light theme's alpha. */
  successTint: 'rgba(111, 194, 154, 0.12)',
  warning: '#E0A84A',
  warningTint: 'rgba(224, 168, 74, 0.12)',
  danger: '#E08A82',
  dangerTint: 'rgba(224, 138, 130, 0.1)',
  overlay: 'rgba(0, 0, 0, 0.64)',
};
