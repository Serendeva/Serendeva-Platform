import type { ReactElement, RefObject } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from 'react-native';
// Per-icon import: the package root would bundle every icon, not just this one.
import Check from 'lucide-react-native/icons/check';
import {
  BottomSheet,
  MIN_TOUCH_TARGET,
  fonts,
  makeStyles,
  spacing,
  useTheme,
} from '../../../design-system';
import { SORT_OPTIONS, type SortId } from '../utils/sort';

interface SortSheetProps {
  readonly visible: boolean;
  readonly selected: SortId;
  /** Called with the chosen order; the sheet closes itself after. */
  readonly onSelect: (id: SortId) => void;
  readonly onClose: () => void;
  /** The chip that opened the sheet. */
  readonly returnFocusTo: RefObject<ViewInstance | null>;
}

const CHECK_SIZE = 20;
const CHECK_STROKE = 1.5;

/** The ways to order the wardrobe, one choice, ticked on the one in force. */
export function SortSheet({
  visible,
  selected,
  onSelect,
  onClose,
  returnFocusTo,
}: SortSheetProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      title="Sort by"
      onClose={onClose}
      returnFocusTo={returnFocusTo}
    >
      <View accessibilityRole="radiogroup" style={styles.group}>
        {SORT_OPTIONS.map(option => {
          const isSelected = option.id === selected;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                onSelect(option.id);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: isSelected }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={[styles.label, isSelected && styles.labelSelected]}>
                {option.label}
              </Text>
              {isSelected ? (
                <Check
                  color={colours.text}
                  size={CHECK_SIZE}
                  strokeWidth={CHECK_STROKE}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    group: {
      // The sheet's content gap would space the rows apart; they sit as one list.
      marginHorizontal: -spacing.lg,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: MIN_TOUCH_TARGET + spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    pressed: {
      backgroundColor: colours.surfaceMuted,
    },
    label: {
      color: colours.text,
      fontFamily: fonts.regular,
      fontSize: 16,
    },
    labelSelected: {
      fontFamily: fonts.semiBold,
    },
  }),
);
