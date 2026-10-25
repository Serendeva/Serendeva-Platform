import { useRef, useState, type ReactElement } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import { describeApiError } from '../../../core/api/errors';
import {
  Button,
  EmptyState,
  JobStatus,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
} from '../../../design-system';
import { useDataExport } from '../hooks/useDataExport';

type Props = NativeStackScreenProps<RootStackParamList, 'DataExport'>;
const REQUEST_ERRORS = {
  EXPORT_ALREADY_RUNNING:
    'Your data is already being prepared. Check again for its status.',
  RATE_LIMIT_EXCEEDED:
    'You have reached the request limit. Please try again later.',
} as const;

/** The export link is fetched only when needed and never saved to the phone or put in navigation. */
export function DataExportScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const { status, request } = useDataExport(useIsFocused());
  const busy = useRef(false);
  const [isOpening, setIsOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const data = status.data;
  const isPending = data?.status === 'PENDING';

  const handleRequest = (): void => {
    if (busy.current || request.isPending || isPending) return;
    busy.current = true;
    setOpenError(null);
    request.mutate(undefined, {
      onSettled: () => {
        busy.current = false;
      },
    });
  };

  const handleDownload = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setIsOpening(true);
    setOpenError(null);
    try {
      // Signed links expire after one hour. Re-read even if the cached export says READY.
      const fresh = await status.refetch();
      if (fresh.isError) throw fresh.error;
      if (!navigation.isFocused()) return;
      if (fresh.data?.status !== 'READY') return;
      const url = fresh.data.downloadUrl;
      if (!url || !/^https:\/\//i.test(url)) {
        setOpenError('The download link is unavailable. Please try again.');
        return;
      }
      await Linking.openURL(url);
    } catch {
      if (navigation.isFocused()) {
        setOpenError(
          'Couldn’t open your download. Check your connection and try again.',
        );
      }
    } finally {
      busy.current = false;
      setIsOpening(false);
    }
  };

  const renderBody = (): ReactElement => {
    if (status.isPending)
      return (
        <View
          accessible
          accessibilityLabel="Checking your export"
          accessibilityLiveRegion="polite"
        >
          <Skeleton height={spacing.xxl * 2} radius="lg" />
        </View>
      );
    if (data === undefined) {
      return (
        <EmptyState
          title="Couldn’t check your export"
          message={describeApiError(status.error)}
          actionLabel="Try again"
          onAction={() => void status.refetch()}
        />
      );
    }
    if (isPending) {
      return (
        <JobStatus
          state="processing"
          title="Preparing your data"
          message="You can leave this screen and come back later. We check for a few minutes; you can check again anytime."
          action={{
            label: 'Check again',
            onPress: () => {
              if (!status.isFetching) void status.refetch();
            },
          }}
        />
      );
    }
    if (data?.status === 'READY') {
      return (
        <>
          <JobStatus
            state="completed"
            title="Your data is ready"
            message="The file is available for 7 days. Each download opens a fresh link."
          />
          <Button
            title="Download file"
            onPress={() => void handleDownload()}
            loading={isOpening}
            disabled={status.isFetching || request.isPending}
          />
        </>
      );
    }
    return (
      <>
        {data?.status === 'FAILED' ? (
          <JobStatus
            state="failed"
            title="Your export couldn’t be prepared"
            message="Please request a new copy."
          />
        ) : null}
        {data?.status === 'EXPIRED' ? (
          <Text style={styles.line}>
            Your previous download has expired. You can request a new copy.
          </Text>
        ) : null}
        <Button
          title="Request my data"
          onPress={handleRequest}
          loading={request.isPending}
          disabled={status.isFetching}
        />
      </>
    );
  };

  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Download my data" onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.line}>
          Get a JSON copy of your profile, wardrobe, outfits and calendar,
          including any body measurements you saved. Images are listed as
          storage references.
        </Text>
        <Text style={styles.line}>
          This file contains private information. Keep it somewhere safe. You
          can request up to 3 copies in 24 hours.
        </Text>
        {renderBody()}
        {status.isError && data !== undefined ? (
          <Text style={styles.error} accessibilityRole="alert">
            Couldn’t refresh your export. {describeApiError(status.error)}
          </Text>
        ) : null}
        {request.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeApiError(request.error, REQUEST_ERRORS)}
          </Text>
        ) : null}
        {openError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {openError}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: { padding: spacing.lg, gap: spacing.md },
    line: { ...typography.body, color: colours.text },
    error: { ...typography.caption, color: colours.error },
  }),
);
