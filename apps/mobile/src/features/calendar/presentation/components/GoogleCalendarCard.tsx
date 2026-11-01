import { useEffect, useState, type ReactElement } from 'react';
import { Alert, AppState, Linking, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  Skeleton,
  makeStyles,
  spacing,
  typography,
} from '../../../../design-system';
import {
  useDisconnectGoogle,
  useGoogleConnection,
  useSyncGoogle,
} from '../hooks/useCalendar';
import { describeCalendarError } from '../utils/errors';

const DISCONNECT_MESSAGE =
  'The events it brought in will be removed from Séréndeva. Your events in Google are not changed.';

function describeLastSync(lastSyncedAt: Date | null): string {
  if (lastSyncedAt === null) return 'Not synced yet.';
  const when = lastSyncedAt.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `Last synced ${when}.`;
}

/** Link Google Calendar so its events show here, sync it, or unlink it. */
export function GoogleCalendarCard(): ReactElement {
  const styles = useStyles();
  const connection = useGoogleConnection();
  const sync = useSyncGoogle();
  const disconnect = useDisconnectGoogle();
  // True from sending the person to Google until they are back in the app.
  const [isAwaitingReturn, setIsAwaitingReturn] = useState(false);
  const { mutate: syncNow } = sync;

  // Once they are back from Google, ask again: the connection is made by then, so this syncs.
  useEffect(() => {
    if (!isAwaitingReturn) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        setIsAwaitingReturn(false);
        syncNow();
      }
    });
    return () => subscription.remove();
  }, [isAwaitingReturn, syncNow]);

  const handleSync = () => {
    if (sync.isPending) return;
    sync.mutate(undefined, {
      onSuccess: outcome => {
        if (outcome.kind === 'authorize') {
          setIsAwaitingReturn(true);
          void Linking.openURL(outcome.authorizationUrl);
        }
      },
    });
  };

  const handleDisconnect = () => {
    Alert.alert('Disconnect Google Calendar?', DISCONNECT_MESSAGE, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disconnect',
        style: 'destructive',
        onPress: () => {
          if (!disconnect.isPending) disconnect.mutate();
        },
      },
    ]);
  };

  const renderBody = (): ReactElement => {
    if (connection.isPending) {
      return <Skeleton height={44} radius="lg" />;
    }
    if (!connection.data) {
      return (
        <>
          <Text style={styles.error} accessibilityRole="alert">
            {describeCalendarError(connection.error)}
          </Text>
          <Button
            title="Try again"
            variant="secondary"
            onPress={() => void connection.refetch()}
          />
        </>
      );
    }
    if (!connection.data.isConnected) {
      return (
        <>
          <Text style={styles.body}>
            Bring your Google events in so outfit ideas can fit your days.
          </Text>
          <Button
            title="Connect Google Calendar"
            onPress={handleSync}
            loading={sync.isPending}
          />
        </>
      );
    }
    return (
      <>
        <Text style={styles.body}>
          {describeLastSync(connection.data.lastSyncedAt)}
        </Text>
        <View style={styles.actions}>
          <Button
            title="Sync now"
            variant="secondary"
            size="sm"
            onPress={handleSync}
            loading={sync.isPending}
          />
          <Button
            title="Disconnect"
            variant="danger"
            size="sm"
            onPress={handleDisconnect}
            loading={disconnect.isPending}
          />
        </View>
      </>
    );
  };

  const synced = sync.data?.kind === 'synced' ? sync.data : null;
  // They came back from Google without allowing it: say so rather than show nothing happened.
  const isUnallowed =
    sync.data?.kind === 'authorize' && !isAwaitingReturn && sync.isSuccess;

  return (
    <Card style={styles.card}>
      <View style={styles.title}>
        <Text style={styles.heading}>Google Calendar</Text>
        {connection.data?.isConnected ? <Badge label="Connected" /> : null}
      </View>
      {renderBody()}
      {synced ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          Synced: {synced.imported} new, {synced.updated} updated,{' '}
          {synced.removed} removed.
        </Text>
      ) : null}
      {isUnallowed ? (
        <Text style={styles.body}>
          Google Calendar isn’t connected yet. Choose Connect to try again.
        </Text>
      ) : null}
      {sync.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {describeCalendarError(sync.error)}
        </Text>
      ) : null}
      {disconnect.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {describeCalendarError(disconnect.error)}
        </Text>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.sm,
    },
    title: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    heading: {
      ...typography.heading,
      color: colours.text,
    },
    body: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
