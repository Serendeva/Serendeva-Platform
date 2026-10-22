/**
 * Atelier palette (light) — mirrors AGENTS/DESIGN_SYSTEM.md §3.1 / Figma Web-Dilma.
 * Dark values arrive with the ThemeProvider (plan Phase 2); until then every screen uses these.
 */
export const colours = {
  /** Primary action fill (ink). */
  primary: '#000000',
  /** Text/icons drawn on top of `primary`. */
  onPrimary: '#FFFFFF',
  background: '#FAF9F5',
  /** `background` at 92 %: a sticky footer or bar that content scrolls beneath (no real blur on Android). */
  backgroundTranslucent: 'rgba(250, 249, 245, 0.92)',
  surface: '#FFFFFF',
  surfaceMuted: '#EEEEEA',
  text: '#000000',
  textSecondary: '#5E5E5B',
  /** Decorative hairline (cards, dividers). Inputs use `borderStrong`. */
  border: 'rgba(196, 199, 199, 0.2)',
  borderStrong: '#7C7C78',
  /** Champagne — fills and decoration; never as text on a light surface. */
  accent: '#D6C4AA',
  /** Champagne that can be read on light surfaces (4.9:1 on background). */
  accentText: '#7F6A47',
  error: '#B3261E',
  success: '#1F6B46',
  warning: '#8A5A0B',
  overlay: 'rgba(0, 0, 0, 0.48)',
} as const;
