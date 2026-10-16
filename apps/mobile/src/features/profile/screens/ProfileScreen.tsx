import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../design-system';
import {
  describeAuthError,
  useAuth,
  useLogout,
  useResendVerification,
} from '../../auth';

export function ProfileScreen() {
  const { user } = useAuth();
  const logout = useLogout();
  const resend = useResendVerification();

  const confirmSignOut = () => {
    Alert.alert(
      'Sign out?',
      'You will need to sign in again to see your wardrobe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () => logout.mutate(),
        },
      ],
    );
  };

  return (
    <Screen edges={['top']}>
      <View style={styles.content}>
        <View>
          <Text style={styles.name} accessibilityRole="header">
            {user ? `${user.firstName} ${user.lastName}` : 'Your profile'}
          </Text>
          {user ? <Text style={styles.email}>{user.email}</Text> : null}
        </View>

        {user && !user.isVerified ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Confirm your email</Text>
            <Text style={styles.noticeBody}>
              {resend.isSuccess
                ? `We sent a new link to ${user.email}.`
                : `We sent a confirmation link to ${user.email}. It can take a minute to arrive.`}
            </Text>
            {resend.isError ? (
              <Text style={styles.noticeError} accessibilityRole="alert">
                {describeAuthError(resend.error)}
              </Text>
            ) : null}
            <Button
              title="Resend email"
              variant="secondary"
              onPress={() => resend.mutate()}
              loading={resend.isPending}
              disabled={resend.isSuccess}
            />
          </View>
        ) : null}

        <View style={styles.spacer} />
        <Button
          title="Sign out"
          variant="secondary"
          onPress={confirmSignOut}
          loading={logout.isPending}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  name: {
    ...typography.h2,
    color: colours.text,
  },
  email: {
    ...typography.body,
    color: colours.textSecondary,
    marginTop: spacing.xs,
  },
  notice: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colours.border,
    borderRadius: radii.md,
    backgroundColor: colours.surface,
  },
  noticeTitle: {
    ...typography.body,
    fontWeight: '600',
    color: colours.text,
  },
  noticeBody: {
    ...typography.body,
    color: colours.textSecondary,
  },
  noticeError: {
    ...typography.caption,
    color: colours.error,
  },
  spacer: {
    flex: 1,
  },
});
