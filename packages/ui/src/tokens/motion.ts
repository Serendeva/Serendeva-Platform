/** Motion (AGENTS/DESIGN_SYSTEM.md §3.3): fast and subtle; animate opacity and transform only. */
export const motion = {
  /** Milliseconds. */
  duration: { instant: 100, quick: 150, normal: 250, slow: 400 },
  /** CSS timing functions: `standard` for moves, `decelerate` to enter, `accelerate` to exit. */
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    decelerate: 'cubic-bezier(0, 0, 0, 1)',
    accelerate: 'cubic-bezier(0.3, 0, 1, 1)',
  },
} as const;

export type DurationName = keyof typeof motion.duration;
export type EasingName = keyof typeof motion.easing;
