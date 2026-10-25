import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { JobResponse } from '@serendeva/types';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import {
  Button,
  fonts,
  makeStyles,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { endedSentence, jobLabel } from '../utils/activityCopy';
import { spokenAge, whenLabel } from '../utils/time';

interface ActivityRowProps {
  readonly job: JobResponse;
  readonly now: number;
  /** Whether there is somewhere to go from the row. */
  readonly canOpen: boolean;
  /** Whether a "Try again" is offered under it. */
  readonly canRetry: boolean;
  readonly onOpen: () => void;
  readonly onRetry: () => void;
}

const STATUS_ICON_SIZE = 16;
const STATUS_ICON_STROKE = 1.5;

/**
 * A finished job as a quiet row: what it was, how it ended (an icon and a word, never colour alone),
 * and when. It opens what the job made when there is something to open. Not the kit's `JobStatus`:
 * that one is a live region with a moving bar, too noisy for a page of history.
 */
export function ActivityRow({
  job,
  now,
  canOpen,
  canRetry,
  onOpen,
  onRetry,
}: ActivityRowProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const isFailed = job.status === 'FAILED';
  const StatusIcon = isFailed ? CircleAlert : CircleCheck;
  const title = jobLabel(job.type);
  const sentence = endedSentence(job);
  const when = job.completedAt ?? job.startedAt ?? job.queuedAt;
  const label = `${title}, ${isFailed ? 'didn’t work' : 'done'}, ${spokenAge(when, now)}. ${sentence}`;

  return (
    <View style={styles.row}>
      <Pressable
        onPress={canOpen ? onOpen : undefined}
        accessibilityRole={canOpen ? 'button' : 'text'}
        accessibilityLabel={label}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sentence}>{sentence}</Text>
        </View>
        <View style={styles.meta}>
          <View style={styles.outcome}>
            <StatusIcon
              color={isFailed ? colours.error : colours.success}
              size={STATUS_ICON_SIZE}
              strokeWidth={STATUS_ICON_STROKE}
            />
            <Text style={styles.outcomeWord}>
              {isFailed ? 'Didn’t work' : 'Done'}
            </Text>
          </View>
          <Text style={styles.when}>{whenLabel(when, now)}</Text>
        </View>
      </Pressable>
      {/* A sibling of the row, not inside it: an accessible parent hides its children from a screen reader. */}
      {canRetry ? (
        <View style={styles.retry}>
          <Button
            title="Try again"
            variant="ghost"
            size="sm"
            accessibilityLabel={`Try again: ${title}`}
            onPress={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colours.border,
    },
    main: {
      minHeight: MIN_TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.md,
    },
    pressed: {
      opacity: 0.7,
    },
    text: {
      flex: 1,
      gap: spacing.xs,
    },
    title: {
      ...typography.body,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    sentence: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    meta: {
      alignItems: 'flex-end',
      gap: spacing.xs,
    },
    outcome: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    outcomeWord: {
      ...typography.bodySmall,
      color: colours.text,
    },
    when: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    // The ghost button grows its touch area by 4 pt above and below: this leaves it the room.
    retry: {
      alignItems: 'flex-end',
      paddingBottom: spacing.sm,
      paddingTop: spacing.xs,
    },
  }),
);
