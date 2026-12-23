import {
  useEffect,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  type TextInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
// Per-icon import: the package root would bundle every icon, not just this one.
import X from 'lucide-react-native/icons/x';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { elevation2 } from '../tokens/elevation';
import { typography } from '../tokens/typography';
import { MIN_TOUCH_TARGET } from '../tokens/touch';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface BottomSheetProps {
  readonly visible: boolean;
  readonly title: string;
  /** Called by the Close control, a tap on the scrim and the Android back button. */
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** The control that opened the sheet: a screen reader's focus goes back to it on close. */
  readonly returnFocusTo?: RefObject<ViewInstance | null>;
}

/** Moves a screen reader's focus to `node` (a no-op where it has no native view). */
function focusOn(node: ViewInstance | TextInstance | null | undefined): void {
  const handle = node ? findNodeHandle(node) : null;
  if (typeof handle === 'number')
    AccessibilityInfo.setAccessibilityFocus(handle);
}

const CLOSE_ICON_SIZE = 24;
const CLOSE_ICON_STROKE = 1.5;
const HANDLE_WIDTH = 40;
const HANDLE_HEIGHT = 4;
/** Tall content scrolls inside the sheet instead of covering the whole screen. */
const MAX_SHEET_HEIGHT = '85%';

/**
 * A panel that rises from the bottom over a dimmed screen (DESIGN_SYSTEM.md §5.1): for a short
 * choice that should not leave the screen it belongs to. Built on the platform `Modal`, so the
 * screen behind is inert and the Android back button closes it. It appears without sliding when
 * the person prefers reduced motion.
 */
export function BottomSheet({
  visible,
  title,
  onClose,
  children,
  returnFocusTo,
}: BottomSheetProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const titleRef = useRef<TextInstance>(null);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (visible) {
      wasVisible.current = true;
    } else if (wasVisible.current) {
      wasVisible.current = false;
      focusOn(returnFocusTo?.current);
    }
  }, [visible, returnFocusTo]);

  return (
    <Modal
      testID="bottom-sheet-modal"
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
      // Once it is on screen, a screen reader starts at the title instead of behind the scrim.
      onShow={() => focusOn(titleRef.current)}
      statusBarTranslucent
    >
      <View style={styles.root}>
        {/* Out of the screen reader's way: the sheet's own Close control is the way out. */}
        <Pressable
          testID="bottom-sheet-scrim"
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={styles.scrim}
        />
        <View
          testID="bottom-sheet"
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}
        >
          <View style={styles.handle} />
          <View style={styles.titleRow}>
            <Text
              ref={titleRef}
              style={styles.title}
              accessibilityRole="header"
            >
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <X
                color={colours.text}
                size={CLOSE_ICON_SIZE}
                strokeWidth={CLOSE_ICON_STROKE}
              />
            </Pressable>
          </View>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    scrim: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colours.overlay,
    },
    sheet: {
      maxHeight: MAX_SHEET_HEIGHT,
      backgroundColor: colours.surface,
      borderTopLeftRadius: radii.xl,
      borderTopRightRadius: radii.xl,
      paddingTop: spacing.sm,
      ...elevation2,
    },
    handle: {
      alignSelf: 'center',
      width: HANDLE_WIDTH,
      height: HANDLE_HEIGHT,
      borderRadius: radii.full,
      backgroundColor: colours.borderStrong,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: spacing.lg,
      paddingRight: spacing.sm,
    },
    title: {
      ...typography.h2,
      color: colours.text,
      flex: 1,
    },
    close: {
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.6,
    },
    content: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
  }),
);
