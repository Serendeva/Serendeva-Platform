import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Lock from 'lucide-react-native/icons/lock';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography } from '../tokens/typography';

interface PrivacyNoteProps {
  /** One plain-language line: why we ask, or how the data is used. */
  readonly children: string;
}

const ICON_SIZE = 20;
const ICON_STROKE = 1.5;

/** A lock and one line on a muted panel: the "why we ask / how it's used" note (DESIGN_SYSTEM.md §5.1). */
export function PrivacyNote({ children }: PrivacyNoteProps): ReactElement {
  return (
    <View
      testID="privacy-note"
      accessible
      accessibilityLabel={children}
      style={styles.note}
    >
      <Lock
        color={colours.text}
        size={ICON_SIZE}
        strokeWidth={ICON_STROKE}
        importantForAccessibility="no"
      />
      <Text style={styles.text}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colours.surfaceMuted,
  },
  text: {
    ...typography.bodySmall,
    color: colours.textSecondary,
    flexShrink: 1,
  },
});
