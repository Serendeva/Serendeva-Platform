import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { colours } from '../tokens/colours';
import { typography } from '../tokens/typography';

interface EyebrowProps {
  readonly children: string;
}

/** The small champagne line above a heading ("Your avatar"). Keeps the casing it is given. */
export function Eyebrow({ children }: EyebrowProps): ReactElement {
  return <Text style={styles.text}>{children}</Text>;
}

const styles = StyleSheet.create({
  text: {
    ...typography.label,
    color: colours.accentText,
  },
});
