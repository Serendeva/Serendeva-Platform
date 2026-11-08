import type { ReactElement } from 'react';
import type { GarmentCategory } from '@serendeva/types';
import { ScrollView, StyleSheet } from 'react-native';
import { Chip, compactHitSlop, spacing } from '../../../design-system';
import type { WardrobeStats } from '../types';
import { CATEGORIES, CATEGORY_LABELS } from '../utils/labels';

interface CategoryFilterProps {
  /** null = "All". */
  readonly selected: GarmentCategory | null;
  readonly onSelect: (category: GarmentCategory | null) => void;
  /** Counts for each tab; tabs show no number until these have loaded. */
  readonly stats?: WardrobeStats;
}

/** The row of category tabs above the wardrobe. Scrolls sideways; "All" comes first. */
export function CategoryFilter({
  selected,
  onSelect,
  stats,
}: CategoryFilterProps): ReactElement {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabs}
      accessibilityRole="tablist"
      style={styles.scroller}
    >
      <Chip
        label="All"
        accessibilityRole="tab"
        selected={selected === null}
        count={stats?.totalCount}
        onPress={() => onSelect(null)}
      />
      {CATEGORIES.map(category => (
        <Chip
          key={category}
          label={CATEGORY_LABELS[category]}
          accessibilityRole="tab"
          selected={selected === category}
          count={stats ? (stats.byCategory[category] ?? 0) : undefined}
          onPress={() => onSelect(category)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroller: {
    // Without this a horizontal ScrollView stretches to fill the column it sits in.
    flexGrow: 0,
  },
  tabs: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    // Room for the chips' extra touch area, which the scroll view would otherwise cut off.
    paddingVertical: compactHitSlop.top,
  },
});
