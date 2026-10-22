import { useEffect, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { routeForAction } from '../../../core/capabilities/notifications/handlers';
import {
  dismiss,
  useNotificationQueue,
} from '../../../core/capabilities/notifications/inAppNotifications';
import { navigationRef } from '../../../core/navigation/navigationRef';
import {
  elevation2,
  makeStyles,
  radii,
  spacing,
  typography,
} from '../../../design-system';

/** Long enough to read two short lines; tapping or closing ends it sooner. */
export const BANNER_VISIBLE_MS = 6_000;

/** The newest in-app notification, over the top of whatever screen is open. */
export function NotificationBanner(): ReactElement | null {
  const styles = useStyles();
  const current = useNotificationQueue(state => state.queue[0]);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => dismiss(current.id), BANNER_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current]);

  if (!current) return null;

  const route = routeForAction(current.action);
  const open = () => {
    dismiss(current.id);
    if (!route || !navigationRef.isReady()) return;
    if (route.name === 'GarmentDetail')
      navigationRef.navigate(route.name, route.params);
    else navigationRef.navigate(route.name);
  };

  return (
    <View
      style={[styles.wrap, { top: insets.top + spacing.sm }]}
      pointerEvents="box-none"
    >
      <View
        style={[styles.banner, current.tone === 'error' && styles.bannerError]}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        <Pressable
          style={styles.content}
          onPress={open}
          accessibilityRole={route ? 'button' : 'text'}
          accessibilityLabel={`${current.title}. ${current.body}`}
        >
          <Text style={styles.title}>{current.title}</Text>
          <Text style={styles.body}>{current.body}</Text>
        </Pressable>
        <Pressable
          onPress={() => dismiss(current.id)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          hitSlop={spacing.sm}
          style={styles.close}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: spacing.md,
      right: spacing.md,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colours.primary,
      backgroundColor: colours.surface,
      // Lift it clearly off the screen beneath (level 2: it floats over everything).
      ...elevation2,
    },
    bannerError: {
      borderColor: colours.error,
    },
    content: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...typography.body,
      fontWeight: '600',
      color: colours.text,
    },
    body: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    close: {
      paddingHorizontal: spacing.xs,
    },
    closeText: {
      color: colours.textSecondary,
      fontSize: 16,
    },
  }),
);
