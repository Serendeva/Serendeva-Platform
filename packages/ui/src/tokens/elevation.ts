/**
 * Elevation (AGENTS/DESIGN_SYSTEM.md §3.3): one soft shadow carries almost everything.
 * Level 0 has no shadow, so only 1 and 2 are tokens. Dark surfaces get a stronger shadow
 * because a light one is invisible on a dark page.
 */

export interface ShadowSpec {
  readonly x: number;
  readonly y: number;
  readonly blur: number;
  readonly spread: number;
  /** Black at this opacity, 0 to 1. */
  readonly opacity: number;
}

export type ElevationLevel = 1 | 2;

export const elevation: Readonly<
  Record<'light' | 'dark', Readonly<Record<ElevationLevel, ShadowSpec>>>
> = {
  light: {
    1: { x: 0, y: 10, blur: 40, spread: -10, opacity: 0.08 },
    2: { x: 0, y: 16, blur: 48, spread: -12, opacity: 0.18 },
  },
  dark: {
    1: { x: 0, y: 10, blur: 40, spread: -10, opacity: 0.4 },
    2: { x: 0, y: 16, blur: 48, spread: -12, opacity: 0.6 },
  },
};
