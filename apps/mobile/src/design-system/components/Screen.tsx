import { type ReactNode, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { makeStyles } from '../theme/makeStyles';

interface ScreenProps {
  readonly children: ReactNode;
  /** Which safe-area edges to pad. Screens inside the tab bar leave `bottom` to the tab bar. */
  readonly edges?: readonly Edge[];
}

/** Full-screen container: app background colour, content kept clear of notches and system bars. */
export function Screen({
  children,
  edges = ['top', 'bottom'],
}: ScreenProps): ReactElement {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {children}
    </SafeAreaView>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colours.background,
    },
  }),
);
