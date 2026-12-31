import { useRef, type ReactElement } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { describeApiError } from '../../../core/api/errors';
import {
  setAppearance,
  useAppearanceStore,
} from '../../../core/infrastructure/appearance/appearanceStore';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Card,
  makeStyles,
  radii,
  Screen,
  ScreenHeader,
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
import { useSavedOutfitCount } from '../../outfits';
import { summarize, usePreferences } from '../../style-preferences';
import { useWardrobeStats } from '../../wardrobe';
import { AppearanceRow } from '../components/AppearanceRow';
import { NotificationsRow } from '../components/NotificationsRow';
import { ProfileHeader } from '../components/ProfileHeader';
import { SettingRow } from '../components/SettingRow';
import { StatsRow, type Stat } from '../components/StatsRow';
import { useAccount } from '../hooks/useAccount';

const WITHDRAW_MESSAGE =
  'Your existing measurements are kept. You won’t be able to make a new avatar until you allow it again. Your avatar stays viewable and deletable.';

const AVATAR_LABELS = {
  READY: 'Ready',
  GENERATING: 'Making',
  PENDING: 'Making',
  FAILED: 'Failed',
} as const;

export function ProfileScreen(): ReactElement {
  const styles = useStyles();
  const { user } = useAuth();
  const logout = useLogout();
  const resend = useResendVerification();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const appearance = useAppearanceStore(s => s.preference);
  const wardrobeStats = useWardrobeStats();
  const savedOutfits = useSavedOutfitCount();
  const avatar = useAvatar();
  const consent = useBodyDataConsent();
  const account = useAccount();
  const preferences = usePreferences();
  const withdraw = useWithdrawBodyDataConsent();
  // A second tap before the first re-renders the row as busy must not send a second request.
  const withdrawing = useRef(false);

  const avatarValue =
    avatar.data === undefined
      ? null
      : avatar.data === null
        ? 'None'
        : AVATAR_LABELS[avatar.data.status];
  const stats: Stat[] = [
    {
      label: 'Garments',
      value: wardrobeStats.data ? String(wardrobeStats.data.totalCount) : null,
    },
    {
      label: 'Outfits',
      value: savedOutfits.data === undefined ? null : String(savedOutfits.data),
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
        <ProfileHeader
          firstName={user?.firstName ?? null}
          lastName={user?.lastName ?? null}
          email={user?.email ?? null}
          onEdit={() => navigation.navigate('EditProfile')}
        />

        <StatsRow stats={stats} />

        <Card style={styles.settings}>
          <AppearanceRow
            value={appearance}
            onChange={preference => void setAppearance(preference)}
          />
          <NotificationsRow />
          {/* A Google-only account has no password to change; until the account is read, assume it has one. */}
          {account.data?.hasPassword === false ? null : (
            <SettingRow
              label="Change password"
              onPress={() => navigation.navigate('ChangePassword')}
            />
          )}
          <SettingRow
            label="Style preferences"
            value={preferences.data ? summarize(preferences.data) : null}
            onPress={() => navigation.navigate('StylePreferences')}
          />
          <SettingRow
            label="Body data & consent"
            value={consentState}
            onPress={openConsent}
            isBusy={withdraw.isPending}
          />
          <SettingRow
            label="Body measurements"
            onPress={() => navigation.navigate('BodyMeasurements')}
          />
          <SettingRow
            label="Download my data"
            onPress={() => navigation.navigate('DataExport')}
          />
          {/* Development builds only: the route does not exist in production. */}
          {__DEV__ ? (
            <SettingRow
              label="Design gallery"
              onPress={() => navigation.navigate('DesignGallery')}
            />
          ) : null}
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
        <Button
          title="Delete account"
          variant="danger"
          onPress={() => navigation.navigate('DeleteAccount')}
        />
        {version ? (
          <Text style={styles.version}>Séréndeva {version}</Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      gap: spacing.lg,
    },
    version: {
      ...typography.caption,
      color: colours.textSecondary,
      textAlign: 'center',
    },
    settings: {
      gap: spacing.sm,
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
  }),
);
