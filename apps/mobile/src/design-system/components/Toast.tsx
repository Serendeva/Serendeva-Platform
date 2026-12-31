import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import X from 'lucide-react-native/icons/x';
import { elevation2 } from '../tokens/elevation';
import { motion } from '../tokens/motion';
import { radii } from '../tokens/radii';
import { spacing } from '../tokens/spacing';
import { MIN_TOUCH_TARGET } from '../tokens/touch';
import { typography } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { TAB_BAR_HEIGHT } from './TabBar';

export interface ToastMessage {
  /** One short sentence: what happened ("Your shirt is ready."). */
  readonly title: string;
  /** At most one thing to do about it. It goes when the toast does, so never make it the only way. */
  readonly action?: { readonly label: string; readonly onPress: () => void };
}

type ShowToast = (message: ToastMessage) => void;

/** As on the web (DESIGN_SYSTEM.md §5.1). */
export const TOAST_VISIBLE_MS = 4_000;
const CLOSE_ICON_SIZE = 20;
const CLOSE_ICON_STROKE = 1.5;
/** How far the toast rises as it fades in. */
const RISE = 8;

interface Shown extends ToastMessage {
  readonly id: number;
}

const ToastContext = createContext<ShowToast | null>(null);

/**
 * Holds the app's toasts and draws one at a time at the bottom, above the tab bar. Queue of one:
 * a toast that arrives while another is showing waits; a newer one replaces the one waiting. It
 * is announced politely, leaves after 4 s, and stays until dismissed while a screen reader is on
 * (there is no time limit to beat). Under reduced motion it appears and leaves without moving.
 */
export function ToastProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const [{ current }, dispatch] = useReducer(queueOfOne, EMPTY);
  const nextId = useRef(0);

  const show = useCallback<ShowToast>(message => {
    nextId.current += 1;
    dispatch({ type: 'show', toast: { ...message, id: nextId.current } });
  }, []);

  // Stable, so a toast arriving behind this one does not restart its timer.
  const handleDismiss = useCallback(
    (id: number) => dispatch({ type: 'dismiss', id }),
    [],
  );

  return (
    <ToastContext value={show}>
      {children}
      {current ? (
        <ToastView key={current.id} toast={current} onDismiss={handleDismiss} />
      ) : null}
    </ToastContext>
  );
}

interface Queue {
  readonly current: Shown | null;
  readonly waiting: Shown | null;
}

const EMPTY: Queue = { current: null, waiting: null };

type QueueAction =
  | { readonly type: 'show'; readonly toast: Shown }
  | { readonly type: 'dismiss'; readonly id: number };

/** One showing, one waiting; dismissing a toast that already went (timer and tap) does nothing. */
function queueOfOne(queue: Queue, action: QueueAction): Queue {
  if (action.type === 'show') {
    return queue.current
      ? { current: queue.current, waiting: action.toast }
      : { current: action.toast, waiting: null };
  }
  if (queue.current?.id !== action.id) return queue;
  return { current: queue.waiting, waiting: null };
}

/** Shows a toast. Needs a `ToastProvider` above the caller. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it.');
  return show;
}

function ToastView({
  toast,
  onDismiss,
}: {
  readonly toast: Shown;
  readonly onDismiss: (id: number) => void;
}): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const isScreenReader = useScreenReader();
  const appear = useSharedValue(0);

  useEffect(() => {
    appear.value = withTiming(1, { duration: motion.quick });
  }, [appear]);

  // Android reads the live region; iOS has none, so the title is queued behind current speech.
  useEffect(() => {
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(toast.title, {
        queue: true,
      });
    }
  }, [toast.title]);

  // Unknown (still being read) counts as on: better to stay than to vanish under a reader.
  useEffect(() => {
    if (isScreenReader !== false) return;
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [isScreenReader, onDismiss, toast.id]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ translateY: (1 - appear.value) * RISE }],
  }));

  const { action } = toast;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottom + TAB_BAR_HEIGHT + spacing.sm }]}
    >
      <Animated.View
        testID="toast"
        accessibilityLiveRegion="polite"
        style={[styles.toast, reduceMotion ? null : animatedStyle]}
      >
        <Text style={styles.title}>{toast.title}</Text>
        {action ? (
          <Button
            title={action.label}
            variant="ghost"
            size="sm"
            onPress={() => {
              onDismiss(toast.id);
              action.onPress();
            }}
          />
        ) : null}
        <Pressable
          onPress={() => onDismiss(toast.id)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={styles.close}
        >
          <X
            color={colours.textSecondary}
            size={CLOSE_ICON_SIZE}
            strokeWidth={CLOSE_ICON_STROKE}
          />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Whether VoiceOver or TalkBack is on; `null` until the answer comes back. */
function useScreenReader(): boolean | null {
  const [isOn, setIsOn] = useState<boolean | null>(null);
  useEffect(() => {
    let isMounted = true;
    let hasUpdate = false;
    const listener = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      enabled => {
        hasUpdate = true;
        setIsOn(enabled);
      },
    );
    AccessibilityInfo.isScreenReaderEnabled().then(
      enabled => {
        if (isMounted && !hasUpdate) setIsOn(enabled);
      },
      () => undefined, // Unknown stays unknown: the toast waits to be dismissed.
    );
    return () => {
      isMounted = false;
      listener.remove();
    };
  }, []);
  return isOn;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: spacing.md,
      right: spacing.md,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingLeft: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
      ...elevation2,
    },
    title: {
      ...typography.bodySmall,
      flex: 1,
      paddingVertical: spacing.sm,
      color: colours.text,
    },
    close: {
      width: MIN_TOUCH_TARGET,
      height: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
);
