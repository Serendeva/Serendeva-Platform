import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';

interface StatProps {
  /** What the figure counts, in a few words; it may wrap onto a second line. */
  readonly label: string;
  /** The figure itself, kept short enough for a third of a phone's width. `null` while it is
   * loading or could not be read: shown as a dash and spoken as "unknown". */
  readonly value: string | null;
  /** A short qualifier under the figure, e.g. "of 10"; read out after it. */
  readonly detail?: string;
  /** Makes the tile a button, e.g. to open what it counts. */
  readonly onPress?: () => void;
}

/** A long figure shrinks to this share of its size to stay on one line in a third-width tile. */
const MIN_VALUE_SCALE = 0.5;
/** Shown in place of a figure that is not known. */
const UNKNOWN = '—';

/**
 * One figure with its caption (DESIGN_SYSTEM.md §5.1): the `metric` value above a `caption`
 * label on a quiet tile, read by a screen reader as a single phrase ("Favourites, 3"). Tiles
 * share a row by being given `flex: 1` by their parent. With `onPress` the tile is a button.
 */
export function Stat({
  label,
  value,
  detail,
  onPress,
}: StatProps): ReactElement {
  const styles = useStyles();
  const figure = value ?? UNKNOWN;
  const said = value ?? 'unknown';
  const spoken = detail ? `${label}, ${said} ${detail}` : `${label}, ${said}`;
  const content = (
    <>
      <Text
        style={styles.value}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={MIN_VALUE_SCALE}
      >
        {figure}
      </Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      <Text style={styles.label}>{label}</Text>
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.tile} accessible accessibilityLabel={spoken}>
      {content}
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
    pressed: {
      opacity: 0.7,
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
