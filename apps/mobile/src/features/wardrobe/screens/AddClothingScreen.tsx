import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  createGarmentSchema,
  type GarmentCategory,
  type GarmentStyle,
} from '@serendeva/types';
import { describeApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  Input,
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../design-system';
import { useAddGarment } from '../hooks/useWardrobe';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  STYLES,
  STYLE_LABELS,
} from '../utils/labels';

type Props = NativeStackScreenProps<RootStackParamList, 'AddClothing'>;

export function AddClothingScreen({ navigation }: Props) {
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  // null = leave it to be detected from the photo.
  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [style, setStyle] = useState<GarmentStyle | null>(null);
  const addGarment = useAddGarment();

  const submit = () => {
    if (addGarment.isPending) return;
    // The same rules the API applies to these fields.
    const parsed = createGarmentSchema.safeParse({
      name: name.trim(),
      ...(category && { category }),
      ...(style && { style }),
    });
    if (!parsed.success || !parsed.data.name) {
      setNameError(
        name.trim().length > 120
          ? 'Keep the name under 120 characters.'
          : 'Give the item a name.',
      );
      return;
    }
    addGarment.mutate(
      {
        name: parsed.data.name,
        category: parsed.data.category,
        style: parsed.data.style,
      },
      { onSuccess: () => navigation.goBack() },
    );
  };

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.photo}>
            <Text style={styles.photoTitle}>Photo</Text>
            <Text style={styles.photoNote}>
              Taking or choosing a photo is connected when the wardrobe is wired
              to the server.
            </Text>
          </View>

          <Input
            label="Name"
            value={name}
            onChangeText={text => {
              setName(text);
              if (nameError) setNameError(undefined);
            }}
            error={nameError}
            placeholder="e.g. Blue Oxford Shirt"
            autoCapitalize="words"
            returnKeyType="done"
          />

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Category</Text>
            <View style={styles.choices}>
              <Chip
                label="Detect for me"
                selected={category === null}
                onPress={() => setCategory(null)}
              />
              {CATEGORIES.map(option => (
                <Chip
                  key={option}
                  label={CATEGORY_LABELS[option]}
                  selected={category === option}
                  onPress={() => setCategory(option)}
                />
              ))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Style (optional)</Text>
            <View style={styles.choices}>
              {STYLES.map(option => (
                <Chip
                  key={option}
                  label={STYLE_LABELS[option]}
                  selected={style === option}
                  // Tapping the chosen style again clears it.
                  onPress={() => setStyle(style === option ? null : option)}
                />
              ))}
            </View>
          </View>

          {addGarment.isError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeApiError(addGarment.error)}
            </Text>
          ) : null}

          <Button
            title="Add to wardrobe"
            onPress={submit}
            loading={addGarment.isPending}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  photo: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 160,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colours.border,
  },
  photoTitle: {
    ...typography.body,
    fontWeight: '600',
    color: colours.text,
  },
  photoNote: {
    ...typography.caption,
    color: colours.textSecondary,
    textAlign: 'center',
  },
  group: {
    gap: spacing.sm,
  },
  groupLabel: {
    ...typography.caption,
    color: colours.textSecondary,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  error: {
    ...typography.caption,
    color: colours.error,
  },
});
