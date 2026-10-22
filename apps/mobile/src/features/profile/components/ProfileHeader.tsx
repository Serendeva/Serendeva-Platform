import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { makeStyles, radii, spacing, typography } from '../../../design-system';

interface ProfileHeaderProps {
  /** Null before the account is known. */
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
}

function initials(firstName: string | null, lastName: string | null): string {
  const letters = [firstName, lastName]
    .map(name => name?.trim().charAt(0).toUpperCase() ?? '')
    .join('');
  return letters || '·';
}

const AVATAR_SIZE = 64;

/** Who is signed in: their initials in a disc, their name and email. */
export function ProfileHeader({
  firstName,
  lastName,
  email,
}: ProfileHeaderProps): ReactElement {
  const styles = useStyles();
  const name = [firstName, lastName].filter(Boolean).join(' ');
  return (
    <View style={styles.row}>
      <View style={styles.disc} accessibilityElementsHidden>
        <Text style={styles.initials}>{initials(firstName, lastName)}</Text>
      </View>
      <View style={styles.text}>
        <Text style={styles.name} accessibilityRole="header">
          {name || 'Your account'}
        </Text>
        {email ? <Text style={styles.email}>{email}</Text> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    disc: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colours.surfaceMuted,
      borderWidth: 1,
      borderColor: colours.border,
    },
    initials: {
      ...typography.h2,
      color: colours.text,
    },
    text: {
      flex: 1,
      gap: spacing.xs / 2,
    },
    name: {
      ...typography.h2,
      color: colours.text,
    },
    email: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
