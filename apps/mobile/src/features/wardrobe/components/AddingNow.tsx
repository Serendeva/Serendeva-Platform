import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  JobStatus,
  makeStyles,
  spacing,
  type JobState,
  typography,
} from '../../../design-system';
import { useGarment } from '../hooks/useWardrobe';
import type { Garment } from '../types';
import { categoryNoun, garmentName } from '../utils/labels';
import { GarmentImage } from './GarmentImage';

interface AddingNowProps {
  /** The garments added on this screen, newest first. */
  readonly ids: readonly string[];
  readonly onView: (garmentId: string) => void;
}

/** What the job row says for a garment's status (DESIGN_SYSTEM.md §7.1). The API has no queued signal for garments. */
function describeStatus(garment: Garment): {
  state: JobState;
  message: string;
} {
  switch (garment.status) {
    case 'UPLOADING':
      return { state: 'queued', message: 'In line, usually under a minute.' };
    case 'PROCESSING':
      return { state: 'processing', message: 'Removing the background…' };
    case 'FAILED':
      return {
        state: 'failed',
        message: 'We couldn’t process this photo. Try a clearer, well-lit one.',
      };
    default:
      return {
        state: 'completed',
        message: `Your ${categoryNoun(garment.category)} is ready.`,
      };
  }
}

/**
 * The "Adding now" list under the capture card: one job row per garment added on this screen,
 * so uploads can be left to finish while the next one is photographed.
 */
export function AddingNow({
  ids,
  onView,
}: AddingNowProps): ReactElement | null {
  const styles = useStyles();
  if (ids.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.heading} accessibilityRole="header">
        Adding now
      </Text>
      {ids.map(id => (
        <AddingRow key={id} garmentId={id} onView={onView} />
      ))}
    </View>
  );
}

function AddingRow({
  garmentId,
  onView,
}: {
  readonly garmentId: string;
  readonly onView: (garmentId: string) => void;
}): ReactElement | null {
  // Seeded from the upload's own response, so the row has data from the start; a failed refresh
  // keeps the last state rather than flashing an error for something still being made.
  const garment = useGarment(garmentId).data;
  if (!garment) return null;

  const { state, message } = describeStatus(garment);
  const isFinished = state === 'completed' || state === 'failed';
  return (
    <JobStatus
      state={state}
      title={garmentName(garment)}
      message={message}
      thumbnail={<GarmentImage garment={garment} showStatusText={false} />}
      action={
        isFinished
          ? { label: 'View', onPress: () => onView(garmentId) }
          : undefined
      }
    />
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    group: {
      gap: spacing.sm,
    },
    heading: {
      ...typography.label,
      color: colours.textSecondary,
    },
  }),
);
