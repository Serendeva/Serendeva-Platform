import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  EmptyState,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
} from '../../../../design-system';
import { MeasurementsReadOnly } from '../components/MeasurementsReadOnly';
import { MeasurementsEditor } from '../components/MeasurementsEditor';
import { useBodyDataConsent } from '../hooks/useBodyDataConsent';
import { useBodyMetrics } from '../hooks/useBodyMetrics';
import { describeBodyMetricsError } from '../utils/bodyMetricsErrors';

/** About one labelled field tall, so the placeholders hold the form's place. */
const FIELD_HEIGHT = 72;

type Props = NativeStackScreenProps<
  RootStackParamList,
  'BodyMeasurements' | 'AvatarMeasurements'
>;

const FIELD_PLACEHOLDERS = [0, 1, 2, 3, 4] as const;

/**
 * Body measurements, from Profile (`BodyMeasurements`) or on the way to an avatar
 * (`AvatarMeasurements`, the same screen with a different action). They are body data, so
 * without consent the person is first sent to the consent screen, which returns here. (Saved
 * measurements are the exception: they can be seen and deleted without it, never changed.)
 */
export function BodyMeasurementsScreen({
  navigation,
  route,
}: Props): ReactElement {
  const consent = useBodyDataConsent();
  const metrics = useBodyMetrics();
  const screenName = route.name;
  const isConsentMissing = consent.data === false;
  const isForAvatar = screenName === 'AvatarMeasurements';
  const hasSaved = metrics.data !== undefined && metrics.data !== null;
  // Without consent, saved measurements can still be seen and deleted (not changed). Once shown
  // that way the screen stays so, also after the delete leaves nothing saved.
  const [isReadOnly, setIsReadOnly] = useState(false);
  const shouldBeReadOnly = isConsentMissing && !isForAvatar && hasSaved;
  // Nothing to look at or delete (or on the way to an avatar): consent is the only way on.
  const needsConsent =
    isConsentMissing && !isReadOnly && (isForAvatar || metrics.data === null);

  // Remembered during render (not in an effect), so there is no frame in between.
  if (shouldBeReadOnly && !isReadOnly) setIsReadOnly(true);

  useEffect(() => {
    if (needsConsent) {
      navigation.replace('BodyDataConsent', { resume: screenName });
    }
  }, [needsConsent, navigation, screenName]);

  if (consent.isPending || metrics.isPending || needsConsent) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Body measurements" onBack={navigation.goBack} />
        <View
          accessible
          accessibilityLabel="Loading your measurements"
          accessibilityLiveRegion="polite"
          style={styles.content}
        >
          {FIELD_PLACEHOLDERS.map(index => (
            <Skeleton key={index} height={FIELD_HEIGHT} radius="md" />
          ))}
        </View>
      </Screen>
    );
  }

  // A failed background check keeps the last answer; only an empty start errors out.
  if (consent.data === undefined || metrics.data === undefined) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Body measurements" onBack={navigation.goBack} />
        <EmptyState
          title="Couldn’t load your measurements"
          message={describeBodyMetricsError(metrics.error ?? consent.error)}
          actionLabel="Try again"
          onAction={() => {
            void consent.refetch();
            void metrics.refetch();
          }}
        />
      </Screen>
    );
  }

  if (isReadOnly || shouldBeReadOnly) {
    return (
      <MeasurementsReadOnly
        saved={metrics.data}
        onBack={navigation.goBack}
        onAllowEditing={() =>
          navigation.replace('BodyDataConsent', { resume: screenName })
        }
      />
    );
  }

  return (
    <MeasurementsEditor
      saved={metrics.data}
      isForAvatar={isForAvatar}
      onBack={navigation.goBack}
      onAvatarStarted={() => {
        // As after the photos: back to the start of the stack, then to the avatar.
        navigation.popToTop();
        navigation.navigate('BodyScanResult');
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
});
