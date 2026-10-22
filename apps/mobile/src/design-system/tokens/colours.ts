/**
 * The Atelier palette, light and dark (AGENTS/DESIGN_SYSTEM.md §3.1 / Figma Web-Dilma). Every key
 * has a value in both, so a screen never has to know which theme it is drawn in: it asks
 * `useTheme()` (or `makeStyles`) for the palette in force.
 */
export interface Colours {
  /** Primary action fill (ink). */
  readonly primary: string;
  /** Text/icons drawn on top of `primary`. */
  readonly onPrimary: string;
  readonly background: string;
  /** `background` at 92 %: a sticky footer or bar that content scrolls beneath (no real blur on Android). */
  readonly backgroundTranslucent: string;
  readonly surface: string;
  readonly surfaceMuted: string;
  readonly text: string;
  readonly textSecondary: string;
  /** Decorative hairline (cards, dividers). Inputs use `borderStrong`. */
  readonly border: string;
  readonly borderStrong: string;
  /** Champagne: fills and decoration. As text it is only readable on dark. */
  readonly accent: string;
  /** Champagne that can be read as text: 4.9:1 on light `background`, `accent` itself on dark. */
  readonly accentText: string;
  readonly error: string;
  readonly success: string;
  readonly warning: string;
  readonly overlay: string;
}

export const lightColours: Colours = {
  primary: '#000000',
  onPrimary: '#FFFFFF',
  background: '#FAF9F5',
  backgroundTranslucent: 'rgba(250, 249, 245, 0.92)',
  surface: '#FFFFFF',
  surfaceMuted: '#EEEEEA',
  text: '#000000',
  textSecondary: '#5E5E5B',
  border: 'rgba(196, 199, 199, 0.2)',
  borderStrong: '#7C7C78',
  accent: '#D6C4AA',
  accentText: '#7F6A47',
  error: '#B3261E',
  success: '#1F6B46',
  warning: '#8A5A0B',
  overlay: 'rgba(0, 0, 0, 0.48)',
};

/**
 * Values are the spec's dark column (`danger` is `error` here). `backgroundTranslucent` is not in
 * the spec: it is `background` at the same 92 %, as in light.
 */
export const darkColours: Colours = {
  primary: '#F5F3EE',
  onPrimary: '#141311',
  background: '#141311',
  backgroundTranslucent: 'rgba(20, 19, 17, 0.92)',
  surface: '#1D1C1A',
  surfaceMuted: '#262522',
  text: '#F5F3EE',
  textSecondary: '#A8A8A4',
  border: 'rgba(196, 199, 199, 0.14)',
  borderStrong: '#8A8A85',
  accent: '#D6C4AA',
  accentText: '#D6C4AA',
  error: '#E08A82',
  success: '#6FC29A',
  warning: '#E0A84A',
  overlay: 'rgba(0, 0, 0, 0.64)',
};

/**
 * The light palette as a constant, for code that has not moved to `useTheme()` yet. Anything
 * drawn from it stays light in dark mode, so new code must not use it.
 */
export const colours = lightColours;
