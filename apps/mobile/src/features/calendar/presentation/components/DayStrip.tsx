import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  fonts,
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import { dayKey, weekdayShort } from '../utils/dates';

interface DayStripProps {
  readonly days: readonly Date[];
  /** The selected day as `YYYY-MM-DD`. */
  readonly selected: string;
  /** The days that have an event, as `YYYY-MM-DD`, with how many. */
  readonly eventCounts: ReadonlyMap<string, number>;
  readonly onSelect: (day: string) => void;
}

function describeDay(date: Date, count: number): string {
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  if (count === 0) return day;
  return `${day}, ${count === 1 ? '1 event' : `${count} events`}`;
}

/** The days ahead in one scrolling row; a dot marks a day with something on. */
export function DayStrip({
  days,
  selected,
  eventCounts,
  onSelect,
}: DayStripProps): ReactElement {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {days.map(date => {
        const key = dayKey(date);
        const count = eventCounts.get(key) ?? 0;
        const isSelected = key === selected;
        return (
          <Pressable
            key={key}
            onPress={() => onSelect(key)}
            accessibilityRole="button"
            accessibilityLabel={describeDay(date, count)}
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [
              styles.day,
              isSelected && styles.selected,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.weekday, isSelected && styles.onSelected]}>
              {weekdayShort(date)}
            </Text>
            <Text style={[styles.number, isSelected && styles.onSelected]}>
              {date.getDate()}
            </Text>
            <View
              style={[
                styles.dot,
                count > 0 && styles.dotOn,
                isSelected && count > 0 && styles.dotOnSelected,
              ]}
            />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const DAY_WIDTH = 52;
const DOT_SIZE = 6;

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      paddingHorizontal: spacing.lg,
      gap: spacing.sm,
    },
    day: {
      width: DAY_WIDTH,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      gap: spacing.xs / 2,
      paddingVertical: spacing.sm,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    selected: {
      backgroundColor: colours.primary,
      borderColor: colours.primary,
    },
    pressed: {
      opacity: 0.7,
    },
    weekday: {
      ...typography.label,
      color: colours.textSecondary,
    },
    number: {
      ...typography.h2,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    onSelected: {
      color: colours.onPrimary,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: radii.full,
      backgroundColor: 'transparent',
    },
    dotOn: {
      backgroundColor: colours.accentText,
    },
    dotOnSelected: {
      backgroundColor: colours.accent,
    },
  }),
);
