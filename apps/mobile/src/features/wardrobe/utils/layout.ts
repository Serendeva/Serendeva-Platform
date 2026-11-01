import { spacing } from '../../../design-system';

/** The wardrobe grid: two cards a row, shared by the grid and its loading skeleton. */
export const GRID_COLUMNS = 2;
// 12 pt between cards (AGENTS/DESIGN_SYSTEM.md §7.4); the scale has no 12, so it is built from two steps.
export const GRID_GAP = spacing.sm + spacing.xs;
export const SIDE_PADDING = spacing.lg;

/** A fixed width per card, so a lone card on the last row does not stretch across both columns. */
export function gridTileWidth(screenWidth: number): number {
  return (
    (screenWidth - SIDE_PADDING * 2 - GRID_GAP * (GRID_COLUMNS - 1)) /
    GRID_COLUMNS
  );
}
