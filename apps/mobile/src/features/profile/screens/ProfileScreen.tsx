import { useRef } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { describeApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Card,
  MIN_TOUCH_TARGET,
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
import {
  useAvatar,
  useBodyDataConsent,
  useWithdrawBodyDataConsent,
} from '../../body-scan';
import { useWardrobeStats } from '../../wardrobe';
import { StatsRow, type Stat } from '../components/StatsRow';

const WITHDRAW_MESSAGE =
  'Your existing measurements are kept. You won’t be able to make a new avatar until you allow it again. Your avatar stays viewable and deletable.';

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
  const consent = useBodyDataConsent();
  const withdraw = useWithdrawBodyDataConsent();
  // A second tap before the first re-renders the row as busy must not send a second request.
  const withdrawing = useRef(false);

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

  const consentState = withdraw.isPending
    ? 'Updating…'
    : consent.isPending
      ? 'Checking…'
      : consent.data === undefined
        ? null
        : consent.data
          ? 'Allowed'
          : 'Not allowed';

  const openConsent = () => {
    if (consent.isPending || withdraw.isPending) return;
    if (consent.data !== true) {
      navigation.navigate('BodyDataConsent', { resume: 'Profile' });
      return;
    }
    Alert.alert('Withdraw consent?', WITHDRAW_MESSAGE, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: () => {
          if (withdrawing.current || withdraw.isPending) return;
          withdrawing.current = true;
          withdraw.mutate(undefined, {
            onSettled: () => {
              withdrawing.current = false;
            },
          });
        },
      },
    ]);
  };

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

        <Card style={styles.settings}>
          <Pressable
            onPress={openConsent}
            accessibilityRole="button"
            accessibilityLabel={
              consentState
                ? `Body data & consent, ${consentState}`
                : 'Body data & consent'
            }
            accessibilityState={{ busy: withdraw.isPending }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>Body data & consent</Text>
            {consentState ? (
              <Text style={styles.rowValue}>{consentState}</Text>
            ) : null}
          </Pressable>
          {withdraw.isError ? (
            <Text style={styles.noticeError} accessibilityRole="alert">
              {describeApiError(withdraw.error)}
            </Text>
          ) : null}
        </Card>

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
  settings: {
    gap: spacing.sm,
  },
  row: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  rowLabel: {
    ...typography.body,
    color: colours.text,
  },
  rowValue: {
    ...typography.bodySmall,
    color: colours.textSecondary,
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
