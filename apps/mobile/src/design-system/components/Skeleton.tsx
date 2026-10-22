import { useEffect, type ReactElement } from 'react';
import { StyleSheet, type DimensionValue } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { radii } from '../tokens/radii';
import { makeStyles } from '../theme/makeStyles';

interface SkeletonProps {
  readonly width?: DimensionValue;
  /** Give a height, or an `aspectRatio` to follow the width (an image's frame). */
  readonly height?: DimensionValue;
  readonly aspectRatio?: number;
  /** Match the shape it stands in for; `lg` by default, like cards and images. */
  readonly radius?: keyof typeof radii;
}

const PULSE_MS = 1200;
const PULSE_LOW = 0.45;

/**
 * A placeholder block that holds a piece of content's place while it loads (DESIGN_SYSTEM.md
 * §5.1): `surfaceMuted`, pulsing softly, and still under reduced motion. It is invisible to screen
 * readers; the screen that shows it says it is loading.
 */
export function Skeleton({
  width = '100%',
  height,
  aspectRatio,
  radius = 'lg',
}: SkeletonProps): ReactElement {
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(
      withTiming(PULSE_LOW, {
        duration: PULSE_MS / 2,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      testID="skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        { width, height, aspectRatio, borderRadius: radii[radius] },
        reduceMotion ? null : animatedStyle,
      ]}
    />
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    block: {
      backgroundColor: colours.surfaceMuted,
    },
  }),
);
