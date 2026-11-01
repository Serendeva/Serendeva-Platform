import type { ReactNode, ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import { spacing } from '../tokens/spacing';
import { typography } from '../tokens/typography';
import { MIN_TOUCH_TARGET } from '../tokens/touch';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

interface ScreenHeaderProps {
  readonly title: string;
  /** A short line under the title, e.g. "14 pieces". */
  readonly subtitle?: string;
  /** One control on the right, e.g. an "Add" button. */
  readonly action?: ReactNode;
  /**
   * For a screen pushed onto the stack: shows a back control on its own row above the title
   * and sets the title one step smaller (title2) than a tab's (title1).
   */
  readonly onBack?: () => void;
}

const BACK_ICON_SIZE = 24;
const BACK_ICON_STROKE = 1.5;

/** The title row every tab starts with, so the tabs read as one app. */
export function ScreenHeader({
  title,
  subtitle,
  action,
  onBack,
}: ScreenHeaderProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <View>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <ChevronLeft
            color={colours.text}
            size={BACK_ICON_SIZE}
            strokeWidth={BACK_ICON_STROKE}
          />
        </Pressable>
      ) : null}
      <View style={styles.header}>
        <View style={styles.text}>
          <Text
            style={onBack ? styles.stackTitle : styles.title}
            accessibilityRole="header"
          >
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action ?? null}
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    back: {
      // The 24 pt icon sits centred in the 44 pt target, so this lines its edge up with the gutter.
      marginLeft: spacing.md,
      marginTop: spacing.sm,
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    pressed: {
      opacity: 0.7,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    text: {
      flexShrink: 1,
    },
    title: {
      ...typography.h1,
      color: colours.text,
    },
    stackTitle: {
      ...typography.h2,
      color: colours.text,
    },
    subtitle: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
