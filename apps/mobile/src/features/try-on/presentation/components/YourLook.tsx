import { useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Input,
  makeStyles,
  spacing,
  typography,
} from '../../../../design-system';
import { describeOutfitError, useSaveLook } from '../../../outfits';
import { categoryLabel, garmentName, type Garment } from '../../../wardrobe';
import { ChosenOutfit } from './ChosenOutfit';

/** The longest name the API accepts for an outfit. */
const NAME_MAX_LENGTH = 80;

interface YourLookProps {
  readonly look: readonly Garment[];
  readonly avatarRevision?: string;
}

/**
 * The garments picked in "Build a look". Trying them on needs an outfit, and saving one keeps it
 * (it shows under Saved outfits), so that is a step the person takes: Save look, then Try on as
 * for any outfit. Key it by the chosen garments so changing the look starts again.
 */
export function YourLook({
  look,
  avatarRevision = '',
}: YourLookProps): ReactElement {
  const styles = useStyles();
  const [name, setName] = useState('');
  const save = useSaveLook();

  if (save.data) {
    return (
      <ChosenOutfit
        outfitId={save.data.id}
        avatarRevision={avatarRevision}
        fallbackTitle="Your look"
        closeLabel="Edit look"
        onClose={() => save.reset()}
      />
    );
  }

  const handleSave = () => {
    const trimmed = name.trim();
    save.mutate({
      garmentIds: look.map(garment => garment.id),
      name: trimmed === '' ? undefined : trimmed,
    });
  };

  return (
    <View style={styles.stack}>
      <Text style={styles.heading}>Your look</Text>
      {look.map(garment => (
        <Text key={garment.id} style={styles.item}>
          {categoryLabel(garment.category)} · {garmentName(garment)}
        </Text>
      ))}
      <Input
        label="Name (optional)"
        value={name}
        onChangeText={setName}
        maxLength={NAME_MAX_LENGTH}
        autoCapitalize="sentences"
        returnKeyType="done"
      />
      {save.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {describeOutfitError(save.error)}
        </Text>
      ) : null}
      <Button
        title="Save look"
        variant="secondary"
        loading={save.isPending}
        onPress={handleSave}
      />
      <Text style={styles.note}>
        Saving keeps it in Saved outfits, and lets you try it on your avatar.
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    stack: {
      gap: spacing.md,
    },
    heading: {
      ...typography.heading,
      color: colours.text,
    },
    item: {
      ...typography.body,
      color: colours.text,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
    note: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
