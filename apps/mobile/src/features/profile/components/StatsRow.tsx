import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { makeStyles, radii, spacing, typography } from '../../../design-system';

export interface Stat {
  readonly label: string;
  /** null while loading or when it could not be read: shown as a dash. */
  readonly value: string | null;
  /** Makes the stat a button, e.g. to open what it counts. */
  readonly onPress?: () => void;
}

/** A row of small figures, e.g. how many items are in the wardrobe. */
export function StatsRow({
  stats,
}: {
  readonly stats: readonly Stat[];
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      {stats.map(stat => {
        const content = (
          <>
            <Text style={styles.value}>{stat.value ?? '—'}</Text>
            <Text style={styles.label}>{stat.label}</Text>
          </>
        );
        return stat.onPress ? (
          <Pressable
            key={stat.label}
            onPress={stat.onPress}
            accessibilityRole="button"
            accessibilityLabel={`${stat.label}: ${stat.value ?? 'unknown'}`}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            {content}
          </Pressable>
        ) : (
          <View
            key={stat.label}
            style={styles.cell}
            accessible
            accessibilityLabel={`${stat.label}: ${stat.value ?? 'unknown'}`}
          >
            {content}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    cell: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
      paddingVertical: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    pressed: {
      opacity: 0.7,
    },
    value: {
      ...typography.h2,
      color: colours.text,
    },
    label: {
      ...typography.caption,
      color: colours.textSecondary,
    },
  }),
);
