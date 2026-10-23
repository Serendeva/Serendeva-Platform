import { useRef, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  Button,
  makeStyles,
  PrivacyNote,
  Screen,
  ScreenHeader,
  spacing,
  typography,
} from '../../../../design-system';
import type { BodyMetrics } from '../../domain/entities/BodyMetrics';
import { useDeleteBodyMetrics } from '../hooks/useBodyMetrics';
import { confirmDeleteMeasurements } from '../utils/confirmDeleteMeasurements';
import { describeBodyMetricsError } from '../utils/bodyMetricsErrors';
import { MeasurementsSummary } from './MeasurementsSummary';

interface MeasurementsReadOnlyProps {
  /** What is still saved; null once the person has deleted it here. */
  readonly saved: BodyMetrics | null;
  readonly onBack: () => void;
  /** Leads to the consent screen, which returns to the editable form. */
  readonly onAllowEditing: () => void;
}

/**
 * Saved measurements while body data is switched off. Changing them needs consent, but erasing
 * them never does (`DELETE /users/me/body-metrics`), so the person can always do that from here.
 */
export function MeasurementsReadOnly({
  saved,
  onBack,
  onAllowEditing,
}: MeasurementsReadOnlyProps): ReactElement {
  const styles = useStyles();
  const remove = useDeleteBodyMetrics();
  // A second tap before the first has re-rendered the button as busy must not send a second request.
  const isSending = useRef(false);

  const handleDelete = (): void =>
    confirmDeleteMeasurements(() => {
      if (remove.isPending || isSending.current) return;
      isSending.current = true;
      remove.mutate(undefined, {
        onSettled: () => {
          isSending.current = false;
        },
      });
    });

  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Body measurements" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        {saved === null ? (
          <Text style={styles.done} accessibilityLiveRegion="polite">
            Your measurements were deleted.
          </Text>
        ) : (
          <>
            <Text style={styles.line}>
              Body data is switched off, so your measurements can’t be changed.
              You can still delete them.
            </Text>
            <MeasurementsSummary metrics={saved} />
          </>
        )}
        <PrivacyNote>
          Your measurements stay private. They are never shared with stores.
        </PrivacyNote>
        {remove.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeBodyMetricsError(remove.error)}
          </Text>
        ) : null}
        {saved === null ? null : (
          <>
            <Button title="Allow body data to edit" onPress={onAllowEditing} />
            <Button
              title="Delete my measurements"
              variant="danger"
              onPress={handleDelete}
              loading={remove.isPending}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    line: {
      ...typography.body,
      color: colours.textSecondary,
    },
    done: {
      ...typography.body,
      color: colours.success,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
