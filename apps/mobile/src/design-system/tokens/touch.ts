/** Smallest touch target, in pt (AGENTS/DESIGN_SYSTEM.md §9). */
export const MIN_TOUCH_TARGET = 44;

/** The height of the compact controls (`Chip`, small `Button`, toggle options). */
export const COMPACT_CONTROL_HEIGHT = 36;

/**
 * Grows a compact control's touch area to `MIN_TOUCH_TARGET` without changing how it looks.
 * `hitSlop` only counts inside the parent's bounds on Android (and is clipped by any ancestor
 * that clips its children), so the parent must itself leave this much room above and below
 * the control, or the extra touch area is lost. Check that wherever a compact control is placed.
 */
export const compactHitSlop = {
  top: (MIN_TOUCH_TARGET - COMPACT_CONTROL_HEIGHT) / 2,
  bottom: (MIN_TOUCH_TARGET - COMPACT_CONTROL_HEIGHT) / 2,
} as const;
