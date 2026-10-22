import { type ReactNode, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colours } from '../tokens/colours';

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
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colours.background,
  },
});
