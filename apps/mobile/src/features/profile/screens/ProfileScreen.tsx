import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Screen,
  ScreenHeader,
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
import { useAvatar } from '../../body-scan';
import { useWardrobeStats } from '../../wardrobe';
import { StatsRow, type Stat } from '../components/StatsRow';

const AVATAR_LABELS = {
  READY: 'Ready',
  GENERATING: 'Making',
  PENDING: 'Making',
  FAILED: 'Failed',
} as const;

export function ProfileScreen() {
  const { user } = useAuth();
  const logout = useLogout();
  const resend = useResendVerification();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const wardrobeStats = useWardrobeStats();
  const avatar = useAvatar();

  const categories = wardrobeStats.data
    ? Object.keys(wardrobeStats.data.byCategory).filter(
        key => key !== 'UNCATEGORIZED',
      ).length
    : null;
  const avatarValue =
    avatar.data === undefined
      ? null
      : avatar.data === null
        ? 'None'
        : AVATAR_LABELS[avatar.data.status];
  const stats: Stat[] = [
    {
      label: 'Items',
      value: wardrobeStats.data ? String(wardrobeStats.data.totalCount) : null,
    },
    {
      label: 'Categories',
      value: categories === null ? null : String(categories),
    },
    {
      label: 'Avatar',
      value: avatarValue,
      onPress: () =>
        navigation.navigate(avatar.data ? 'BodyScanResult' : 'BodyScanIntro'),
    },
  ];
  const version = Constants.expoConfig?.version;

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
      <ScreenHeader title="Profile" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.account}>
          <Text style={styles.name}>
            {user ? `${user.firstName} ${user.lastName}` : 'Your account'}
          </Text>
          {user ? <Text style={styles.email}>{user.email}</Text> : null}
        </View>

        <StatsRow stats={stats} />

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

        <Button
          title="Sign out"
          variant="secondary"
          onPress={confirmSignOut}
          loading={logout.isPending}
        />
        {version ? (
          <Text style={styles.version}>Séréndeva {version}</Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  account: {
    gap: spacing.xs,
  },
  version: {
    ...typography.caption,
    color: colours.textSecondary,
    textAlign: 'center',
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
});
