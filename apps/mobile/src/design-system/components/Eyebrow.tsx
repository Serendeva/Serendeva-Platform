import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';

interface EyebrowProps {
  readonly children: string;
}

/** The small champagne line above a heading ("Your avatar"). Keeps the casing it is given. */
export function Eyebrow({ children }: EyebrowProps): ReactElement {
  const styles = useStyles();
  return <Text style={styles.text}>{children}</Text>;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    text: {
      ...typography.label,
      color: colours.accentText,
    },
  }),
);
