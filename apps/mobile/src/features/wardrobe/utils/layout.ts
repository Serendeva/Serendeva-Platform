import { spacing } from '../../../design-system';

/** The wardrobe grid: two cards a row, shared by the grid and its loading skeleton. */
export const GRID_COLUMNS = 2;
export const GRID_GAP = spacing.md;
export const SIDE_PADDING = spacing.lg;

/** A fixed width per card, so a lone card on the last row does not stretch across both columns. */
export function gridTileWidth(screenWidth: number): number {
  return (
    (screenWidth - SIDE_PADDING * 2 - GRID_GAP * (GRID_COLUMNS - 1)) /
    GRID_COLUMNS
  );
}
