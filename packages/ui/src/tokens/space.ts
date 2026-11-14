/**
 * Spacing: an 8 px grid with a 4 px half step (AGENTS/DESIGN_SYSTEM.md §3.3).
 * Keys are quarter-rem steps (`space[4]` = 16 px), matching the `--space-N` CSS variables.
 */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  6: 24,
  8: 32,
  12: 48,
  16: 64,
  24: 96,
  32: 128,
} as const;

export type SpaceStep = keyof typeof space;
