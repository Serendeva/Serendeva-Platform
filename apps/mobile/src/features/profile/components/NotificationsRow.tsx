import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { makeStyles, spacing, typography } from '../../../design-system';
import { usePushSetting, type PushSetting } from '../../notifications';
import { SettingRow } from './SettingRow';

const VALUES: Readonly<Record<PushSetting['status'], string | null>> = {
  loading: null,
  unavailable: 'Not available here',
  on: 'On',
  off: 'Off',
  blocked: 'Blocked in Settings',
};

/**
 * Push notifications, for when something you waited on is done. The first press asks the phone's
 * permission (the only place the app asks); once allowed, pressing switches it off for this account.
 */
export function NotificationsRow(): ReactElement {
  const styles = useStyles();
  const { setting, toggle, isBusy, error } = usePushSetting();
  return (
    <>
      <SettingRow
        label="Notifications"
        value={VALUES[setting.status]}
        onPress={toggle}
        isBusy={isBusy}
      />
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    error: {
      ...typography.caption,
      color: colours.error,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
  }),
);
