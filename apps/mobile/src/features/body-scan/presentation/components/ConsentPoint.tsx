import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import {
  makeStyles,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';

interface ConsentPointProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
}

const DISC_SIZE = 40;
const ICON_SIZE = 20;
const ICON_STROKE = 1.5;

/** One thing the person is agreeing to: an icon in a muted disc, a heading and a line of detail. */
export function ConsentPoint({
  icon: Icon,
  title,
  description,
}: ConsentPointProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${description}`}
      style={styles.row}
    >
      <View style={styles.disc}>
        <Icon color={colours.text} size={ICON_SIZE} strokeWidth={ICON_STROKE} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    disc: {
      width: DISC_SIZE,
      height: DISC_SIZE,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colours.surfaceMuted,
    },
    text: {
      flex: 1,
      gap: spacing.xs / 2,
    },
    title: {
      ...typography.heading,
      color: colours.text,
    },
    description: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
