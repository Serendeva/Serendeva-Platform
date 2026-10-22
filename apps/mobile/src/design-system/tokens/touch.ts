/** Smallest touch target, in pt (AGENTS/DESIGN_SYSTEM.md §9). */
export const MIN_TOUCH_TARGET = 44;

/** The height of the compact controls (`Chip`, small `Button`, toggle options). */
export const COMPACT_CONTROL_HEIGHT = 36;

/**
 * Grows a compact control's touch area to `MIN_TOUCH_TARGET` without changing how it looks.
 * The parent must leave this much room above and below, or the touch never reaches the control.
 */
export const compactHitSlop = {
  top: (MIN_TOUCH_TARGET - COMPACT_CONTROL_HEIGHT) / 2,
  bottom: (MIN_TOUCH_TARGET - COMPACT_CONTROL_HEIGHT) / 2,
} as const;
