import { useEffect, useState, type ReactNode, type ReactElement } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts, typography } from '../tokens/typography';
import { Button } from './Button';
import { Card } from './Card';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

export type JobState = 'queued' | 'processing' | 'completed' | 'failed';

interface JobStatusProps {
  readonly state: JobState;
  /** What the job is for, e.g. the garment's name. */
  readonly title: string;
  /** What is happening or what to do next, in plain words (DESIGN_SYSTEM.md §7.1). */
  readonly message: string;
  /** A small picture of the thing being made, shown before the text. */
  readonly thumbnail?: ReactNode;
  /** The one thing the person can do about it, e.g. "View". */
  readonly action?: { readonly label: string; readonly onPress: () => void };
}

const BAR_HEIGHT = 2;
/** How much of the track the moving part covers. */
const BAR_SEGMENT = 0.4;
const BAR_SWEEP_MS = 1200;
const STATE_ICON_SIZE = 16;
const STATE_ICON_STROKE = 1.5;

/**
 * The async-job row (DESIGN_SYSTEM.md §7.1): what is being made, where it is, and what to do
 * next. Queued and processing show a 2 px indeterminate bar (the API sends no percentage);
 * completed and failed show their outcome in words and an icon, never by colour alone.
 */
export function JobStatus({
  state,
  title,
  message,
  thumbnail,
  action,
}: JobStatusProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const working = state === 'queued' || state === 'processing';

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        {/* One announcement per change ("<title>, <message>"); the action stays its own control. */}
        <View
          testID="job-status"
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${title}, ${message}`}
          style={styles.info}
        >
          {thumbnail ? <View style={styles.thumbnail}>{thumbnail}</View> : null}
          <View style={styles.text}>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.messageRow}>
              {state === 'completed' ? (
                <CircleCheck
                  color={colours.success}
                  size={STATE_ICON_SIZE}
                  strokeWidth={STATE_ICON_STROKE}
                />
              ) : null}
              {state === 'failed' ? (
                <CircleAlert
                  color={colours.error}
                  size={STATE_ICON_SIZE}
                  strokeWidth={STATE_ICON_STROKE}
                />
              ) : null}
              <Text style={styles.message}>{message}</Text>
            </View>
          </View>
        </View>
        {action ? (
          <Button
            title={action.label}
            variant="ghost"
            onPress={action.onPress}
          />
        ) : null}
      </View>
      {working ? <IndeterminateBar /> : null}
    </Card>
  );
}

/** A 2 px track with a segment sweeping across it; the segment stands still under reduced motion. */
function IndeterminateBar() {
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);

  return (
    <View
      testID="job-status-bar"
      onLayout={(event: LayoutChangeEvent) =>
        setTrackWidth(event.nativeEvent.layout.width)
      }
      style={styles.track}
    >
      {reduceMotion ? (
        <View testID="job-status-bar-still" style={styles.stillSegment} />
      ) : (
        <MovingSegment trackWidth={trackWidth} />
      )}
    </View>
  );
}

function MovingSegment({ trackWidth }: { readonly trackWidth: number }) {
  const styles = useStyles();
  const sweep = useSharedValue(0);

  useEffect(() => {
    sweep.value = withRepeat(
      withTiming(1, { duration: BAR_SWEEP_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(sweep);
  }, [sweep]);

  const animatedStyle = useAnimatedStyle(() => ({
    // From fully off the left edge to fully off the right edge.
    transform: [
      {
        translateX:
          (sweep.value * (1 + BAR_SEGMENT) - BAR_SEGMENT) * trackWidth,
      },
    ],
  }));

  return (
    <Animated.View
      testID="job-status-bar-moving"
      style={[styles.segment, animatedStyle]}
    />
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    info: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    thumbnail: {
      width: 48,
      height: 48,
      borderRadius: radii.sm,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    text: {
      flex: 1,
      gap: spacing.xs / 2,
    },
    title: {
      ...typography.bodySmall,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    messageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    message: {
      ...typography.bodySmall,
      color: colours.textSecondary,
      flexShrink: 1,
    },
    track: {
      height: BAR_HEIGHT,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    segment: {
      width: `${BAR_SEGMENT * 100}%`,
      height: BAR_HEIGHT,
      backgroundColor: colours.text,
    },
    stillSegment: {
      width: `${BAR_SEGMENT * 100}%`,
      height: BAR_HEIGHT,
      marginLeft: `${((1 - BAR_SEGMENT) / 2) * 100}%`,
      backgroundColor: colours.text,
    },
  }),
);
