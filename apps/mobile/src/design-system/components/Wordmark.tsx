import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';

interface WordmarkProps {
  /** `large` for the splash, `small` for the top of a screen. */
  readonly size?: 'large' | 'small';
}

/** The brand name set in type, with no symbol beside it (DESIGN_SYSTEM.md §1). */
export function Wordmark({ size = 'large' }: WordmarkProps): ReactElement {
  const styles = useStyles();
  return (
    // Read as the name, not spelled out letter by letter in capitals.
    <Text
      style={size === 'large' ? styles.large : styles.small}
      accessibilityLabel="Séréndeva"
    >
      SÉRÉNDEVA
    </Text>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    large: {
      ...typography.wordmark,
      color: colours.text,
    },
    small: {
      ...typography.wordmarkSmall,
      color: colours.text,
    },
  }),
);
