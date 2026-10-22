import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { colours } from '../tokens/colours';
import { typography } from '../tokens/typography';

interface WordmarkProps {
  /** `large` for the splash, `small` for the top of a screen. */
  readonly size?: 'large' | 'small';
}

/** The brand name set in type, with no symbol beside it (DESIGN_SYSTEM.md §1). */
export function Wordmark({ size = 'large' }: WordmarkProps): ReactElement {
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

const styles = StyleSheet.create({
  large: {
    ...typography.wordmark,
    color: colours.text,
  },
  small: {
    ...typography.wordmarkSmall,
    color: colours.text,
  },
});
