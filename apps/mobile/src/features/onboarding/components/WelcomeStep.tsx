import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import Shirt from 'lucide-react-native/icons/shirt';
import Sparkles from 'lucide-react-native/icons/sparkles';
import User from 'lucide-react-native/icons/user';
import {
  Button,
  makeStyles,
  PrivacyNote,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { StepLayout } from './StepLayout';

interface WelcomeStepProps {
  readonly onNext: () => void;
}

const ABOUT: readonly {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly body: string;
}[] = [
  {
    icon: Shirt,
    title: 'Digitise your wardrobe',
    body: 'Photograph what you own and we’ll sort it for you.',
  },
  {
    icon: User,
    title: 'See yourself in outfits',
    body: 'Try looks on a 3D avatar made to your proportions.',
  },
  {
    icon: Sparkles,
    title: 'Get daily suggestions',
    body: 'Fresh ideas from your own closet, every day.',
  },
];

const DISC_SIZE = 40;
const ICON_SIZE = 20;
const ICON_STROKE = 1.5;

/** What Séréndeva does, in three lines, and that body data stays private. */
export function WelcomeStep({ onNext }: WelcomeStepProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <StepLayout actions={<Button title="Get started" onPress={onNext} />}>
      {ABOUT.map(({ icon: Icon, title, body }) => (
        <View
          key={title}
          accessible
          accessibilityLabel={`${title}. ${body}`}
          style={styles.row}
        >
          <View style={styles.disc}>
            <Icon
              color={colours.text}
              size={ICON_SIZE}
              strokeWidth={ICON_STROKE}
            />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        </View>
      ))}
      <PrivacyNote>Your body data stays private.</PrivacyNote>
    </StepLayout>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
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
      flexShrink: 1,
    },
    title: {
      ...typography.body,
      fontWeight: '600',
      color: colours.text,
    },
    body: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
