import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button, makeStyles, typography } from '../../../design-system';
import { StepLayout } from './StepLayout';

interface DoneStepProps {
  readonly onDone: () => void;
}

export function DoneStep({ onDone }: DoneStepProps): ReactElement {
  const styles = useStyles();
  return (
    <StepLayout actions={<Button title="Start exploring" onPress={onDone} />}>
      <Text style={styles.body}>
        Your wardrobe, outfits and avatar are one tap away. You can change your
        style any time in Profile.
      </Text>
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
