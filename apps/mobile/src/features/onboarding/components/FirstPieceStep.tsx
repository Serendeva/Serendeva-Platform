import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button, makeStyles, typography } from '../../../design-system';
import { useWardrobeStats } from '../../wardrobe';
import { StepLayout } from './StepLayout';
import { StepNote } from './StepNote';

interface FirstPieceStepProps {
  readonly onAdd: () => void;
  readonly onNext: () => void;
}

/** Opens Add garment; coming back with one added ticks the step. */
export function FirstPieceStep({
  onAdd,
  onNext,
}: FirstPieceStepProps): ReactElement {
  const styles = useStyles();
  const stats = useWardrobeStats();
  const hasAdded = (stats.data?.totalCount ?? 0) > 0;

  return (
    <StepLayout
      actions={
        hasAdded ? (
          <>
            <Button title="Continue" onPress={onNext} />
            <Button title="Add another" variant="secondary" onPress={onAdd} />
          </>
        ) : (
          <>
            <Button title="Add garment" onPress={onAdd} />
            <Button title="Not now" variant="ghost" onPress={onNext} />
          </>
        )
      }
    >
      <Text style={styles.body}>
        Lay a piece flat on a plain surface and photograph it. We remove the
        background and note its colour and style.
      </Text>
      {hasAdded ? <StepNote>Your first piece is added.</StepNote> : null}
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
