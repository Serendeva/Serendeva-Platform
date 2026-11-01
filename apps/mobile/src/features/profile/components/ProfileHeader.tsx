import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  makeStyles,
  MIN_TOUCH_TARGET,
  radii,
  spacing,
  typography,
} from '../../../design-system';

interface ProfileHeaderProps {
  /** Null before the account is known. */
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  /** Makes the whole header a button that opens the edit form, with an "Edit" cue on the right. */
  readonly onEdit?: () => void;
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
  onEdit,
}: ProfileHeaderProps): ReactElement {
  const styles = useStyles();
  const name = [firstName, lastName].filter(Boolean).join(' ');
  const content = (
    <>
      <View style={styles.disc} accessibilityElementsHidden>
        <Text style={styles.initials}>{initials(firstName, lastName)}</Text>
      </View>
      <View style={styles.text}>
        <Text style={styles.name} accessibilityRole="header">
          {name || 'Your account'}
        </Text>
        {email ? <Text style={styles.email}>{email}</Text> : null}
      </View>
      {onEdit ? <Text style={styles.edit}>Edit</Text> : null}
    </>
  );
  return onEdit ? (
    <Pressable
      onPress={onEdit}
      accessibilityRole="button"
      accessibilityLabel={name ? `Edit profile, ${name}` : 'Edit profile'}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: MIN_TOUCH_TARGET,
    },
    pressed: {
      opacity: 0.7,
    },
    edit: {
      ...typography.label,
      color: colours.accentText,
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
