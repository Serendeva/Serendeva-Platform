import type { ReactElement } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { makeStyles, spacing, useTheme, Wordmark } from '../../design-system';

/**
 * The launch loading screen (DESIGN_SYSTEM.md §13.2): the wordmark centred on `bg`, with a quiet
 * indicator below it. Shown while the fonts load and the stored session is checked, before any
 * navigator mounts; it holds no data, so it can be left the instant the app is ready.
 */
export function BootSplash(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <View style={styles.container} accessibilityLabel="Séréndeva">
      <Wordmark />
      <ActivityIndicator
        color={colours.textSecondary}
        accessibilityLabel="Loading"
        style={styles.indicator}
      />
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colours.background,
    },
    indicator: {
      marginTop: spacing.lg,
    },
  }),
);
