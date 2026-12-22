import type { ReactElement, RefObject } from 'react';
import { StyleSheet, Text, View, type ViewInstance } from 'react-native';
import type { GarmentStyle, Season } from '@serendeva/types';
import {
  BottomSheet,
  Button,
  Chip,
  makeStyles,
  spacing,
  typography,
} from '../../../design-system';
import { SEASONS, SEASON_LABELS, activeFilterCount } from '../utils/filters';
import { STYLES, STYLE_LABELS } from '../utils/labels';

interface FilterSheetProps {
  readonly visible: boolean;
  readonly style: GarmentStyle | null;
  readonly season: Season | null;
  /** Tapping the chosen one again passes `null`: clear it. */
  readonly onStyleChange: (style: GarmentStyle | null) => void;
  readonly onSeasonChange: (season: Season | null) => void;
  readonly onClear: () => void;
  readonly onClose: () => void;
  /** The chip that opened the sheet. */
  readonly returnFocusTo: RefObject<ViewInstance | null>;
}

/**
 * Style and season, a choice of one each. Choices apply as they are made (the list behind the
 * sheet updates), so "Show results" just closes it.
 */
export function FilterSheet({
  visible,
  style,
  season,
  onStyleChange,
  onSeasonChange,
  onClear,
  onClose,
  returnFocusTo,
}: FilterSheetProps): ReactElement {
  const styles = useStyles();
  const hasFilters = activeFilterCount({ style, season }) > 0;

  return (
    <BottomSheet
      visible={visible}
      title="Filter"
      onClose={onClose}
      returnFocusTo={returnFocusTo}
    >
      <View style={styles.group}>
        <Text style={styles.groupTitle} accessibilityRole="header">
          Style
        </Text>
        <View style={styles.chips}>
          {STYLES.map(option => (
            <Chip
              key={option}
              label={STYLE_LABELS[option]}
              selected={style === option}
              onPress={() => onStyleChange(style === option ? null : option)}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.groupTitle} accessibilityRole="header">
          Season
        </Text>
        <View style={styles.chips}>
          {SEASONS.map(option => (
            <Chip
              key={option}
              label={SEASON_LABELS[option]}
              selected={season === option}
              onPress={() => onSeasonChange(season === option ? null : option)}
            />
          ))}
        </View>
        {/* Remove this line once the API returns an item's season. */}
        <Text style={styles.note}>
          Season filters work on the season you set; it isn’t shown on items
          yet.
        </Text>
      </View>

      <View style={styles.actions}>
        <Button title="Show results" onPress={onClose} />
        <Button
          title="Clear filters"
          variant="ghost"
          disabled={!hasFilters}
          onPress={onClear}
        />
      </View>
    </BottomSheet>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    group: {
      gap: spacing.sm,
    },
    groupTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      // Wider than the chips' extra touch area on each side, so rows do not overlap.
      gap: spacing.sm,
    },
    note: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    actions: {
      gap: spacing.xs,
    },
  }),
);
