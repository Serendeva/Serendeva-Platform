import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Button,
  makeStyles,
  PrivacyNote,
  typography,
} from '../../../design-system';
import { StepLayout } from './StepLayout';

interface AvatarStepProps {
  readonly onStart: () => void;
  readonly onNext: () => void;
}

/** Explains what an avatar needs, and opens the avatar screens (which ask for consent themselves). */
export function AvatarStep({ onStart, onNext }: AvatarStepProps): ReactElement {
  const styles = useStyles();
  return (
    <StepLayout
      actions={
        <>
          <Button title="Make avatar" onPress={onStart} />
          <Button title="Not now" variant="ghost" onPress={onNext} />
        </>
      }
    >
      <Text style={styles.body}>
        Your avatar is made from a few photos of you, or from your measurements.
        It needs your permission to use body data, and we ask before anything is
        taken.
      </Text>
      <PrivacyNote>Your photos and measurements are never shared.</PrivacyNote>
    </StepLayout>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    body: {
      ...typography.body,
      color: colours.textSecondary,
    },
  }),
);
