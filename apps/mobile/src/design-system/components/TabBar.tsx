import type { ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { typography, fonts } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

export interface TabBarItem {
  readonly key: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

interface TabBarProps {
  readonly items: readonly TabBarItem[];
  /** The `key` of the open tab. */
  readonly activeKey: string;
  readonly onSelect: (key: string) => void;
  readonly onLongPress?: (key: string) => void;
}

const ICON_SIZE = 24;
const ICON_STROKE = 1.5;
/** Tall enough for icon, label and dot, and over the 44 pt touch minimum. */
const ITEM_MIN_HEIGHT = 56;
/** How far the bar rises above the bottom safe area; floating things (a toast) sit above it. */
export const TAB_BAR_HEIGHT = ITEM_MIN_HEIGHT;
const DOT_SIZE = 4;
/** The dot of a tab that is not open: still laid out, but not drawn. */
const DOT_HIDDEN = 'transparent';

/** Bottom tabs: icon over label; the open tab is ink with a small champagne dot beneath. */
export function TabBar({
  items,
  activeKey,
  onSelect,
  onLongPress,
}: TabBarProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: bottom }]}
    >
      {items.map(({ key, label, icon: Icon }) => {
        const active = key === activeKey;
        const colour = active ? colours.text : colours.textSecondary;
        return (
          <Pressable
            key={key}
            onPress={() => onSelect(key)}
            onLongPress={onLongPress ? () => onLongPress(key) : undefined}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            style={styles.item}
          >
            <Icon color={colour} size={ICON_SIZE} strokeWidth={ICON_STROKE} />
            <Text
              style={[
                styles.label,
                active && styles.labelActive,
                { color: colour },
              ]}
            >
              {label}
            </Text>
            {/* Always laid out, so the open tab does not shift its neighbours. */}
            <View style={[styles.dot, active && styles.dotActive]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      backgroundColor: colours.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colours.border,
    },
    item: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs / 2,
      minHeight: ITEM_MIN_HEIGHT,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    label: {
      ...typography.caption,
      fontFamily: fonts.medium,
    },
    labelActive: {
      fontFamily: fonts.semiBold,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: radii.full,
      backgroundColor: DOT_HIDDEN,
    },
    dotActive: {
      backgroundColor: colours.accentText,
    },
  }),
);
