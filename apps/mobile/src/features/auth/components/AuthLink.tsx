import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { fonts, makeStyles, spacing, typography } from '../../../design-system';

interface AuthLinkProps {
  /** The sentence leading up to the link, e.g. "New to Séréndeva?". */
  readonly prompt: string;
  readonly label: string;
  readonly onPress: () => void;
}

/** "New to Séréndeva? Create account" — the footer link between the sign-in and sign-up screens. */
export function AuthLink({
  prompt,
  label,
  onPress,
}: AuthLinkProps): ReactElement {
  const styles = useStyles();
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

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    prompt: {
      ...typography.body,
      color: colours.textSecondary,
    },
    link: {
      ...typography.body,
      fontFamily: fonts.semiBold,
      color: colours.accentText,
    },
  }),
);
