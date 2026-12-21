import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';

interface StatProps {
  /** What the figure counts, in a few words; it may wrap onto a second line. */
  readonly label: string;
  /** The figure itself, kept short enough for a third of a phone's width. */
  readonly value: string;
  /** A short qualifier under the figure, e.g. "of 10"; read out after it. */
  readonly detail?: string;
}

/** A long figure shrinks to this share of its size to stay on one line in a third-width tile. */
const MIN_VALUE_SCALE = 0.5;

/**
 * One figure with its caption (DESIGN_SYSTEM.md §5.1): the `metric` value above a `caption`
 * label on a quiet tile, read by a screen reader as a single phrase ("Favourites, 3"). Tiles
 * share a row by being given `flex: 1` by their parent.
 */
export function Stat({ label, value, detail }: StatProps): ReactElement {
  const styles = useStyles();
  const spoken = detail ? `${label}, ${value} ${detail}` : `${label}, ${value}`;
  return (
    <View style={styles.tile} accessible accessibilityLabel={spoken}>
      <Text
        style={styles.value}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={MIN_VALUE_SCALE}
      >
        {value}
      </Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    tile: {
      flex: 1,
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    value: {
      ...typography.metric,
      color: colours.text,
      fontVariant: ['tabular-nums'],
    },
    detail: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    label: {
      ...typography.caption,
      color: colours.textSecondary,
      textAlign: 'center',
    },
  }),
);
