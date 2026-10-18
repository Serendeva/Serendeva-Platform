import { Pressable, StyleSheet, Text } from 'react-native';
import { colours, spacing, typography } from '../../../design-system';

interface AuthLinkProps {
  /** The sentence leading up to the link, e.g. "New here?". */
  readonly prompt: string;
  readonly label: string;
  readonly onPress: () => void;
}

/** "New here? Create an account" — the footer link between the sign-in and sign-up screens. */
export function AuthLink({ prompt, label, onPress }: AuthLinkProps) {
  return (
    <>
      <Text style={styles.prompt}>{prompt}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="link"
        hitSlop={spacing.sm}
      >
        <Text style={styles.link}>{label}</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  prompt: {
    ...typography.body,
    color: colours.textSecondary,
  },
  link: {
    ...typography.body,
    color: colours.primary,
    fontWeight: '600',
  },
});
