import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  updateGarmentSchema,
  type GarmentCategory,
  type GarmentStyle,
  type UpdateGarmentInput,
} from '@serendeva/types';
import {
  Button,
  Chip,
  Input,
  makeStyles,
  spacing,
  typography,
} from '../../../design-system';
import { isApiError } from '../../../core/api/errors';
import { useUpdateGarment } from '../hooks/useWardrobe';
import type { Garment } from '../types';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  STYLES,
  STYLE_LABELS,
} from '../utils/labels';
import { describeWardrobeError } from '../utils/errors';

interface Props {
  readonly saved: Garment;
  readonly onDone: () => void;
}

/** Keep a draft across refetches and send only edited fields, preserving unshown attributes. */
export function GarmentEditForm({ saved, onDone }: Props): ReactElement {
  const styles = useStyles();
  const update = useUpdateGarment();
  const isSubmitting = useRef(false);
  const [initial] = useState(saved);
  const [name, setName] = useState(saved.name ?? '');
  const [category, setCategory] = useState<GarmentCategory | null>(
    saved.category,
  );
  const [style, setStyle] = useState<GarmentStyle | null>(saved.style);
  const [nameError, setNameError] = useState<string | undefined>();
  const changes: UpdateGarmentInput = {
    ...(name.trim() !== (initial.name ?? '').trim() && { name: name.trim() }),
    ...(category !== initial.category && category !== null && { category }),
    ...(style !== initial.style && style !== null && { style }),
  };
  const hasChanges = Object.keys(changes).length > 0;

  // Leaving (the header's Back, Android back, a swipe) with edits not saved asks first. Not after
  // a save (it leaves on purpose), and not once the item is gone, since the edits cannot be saved.
  const navigation = useNavigation();
  const hasSaved = useRef(false);
  const isGone = isApiError(update.error, 'GARMENT_NOT_FOUND');
  const shouldAsk = hasChanges && !isGone;
  useEffect(() => {
    if (!shouldAsk) return undefined;
    return navigation.addListener('beforeRemove', event => {
      if (hasSaved.current) return;
      event.preventDefault();
      Alert.alert('Discard your changes?', 'What you changed won’t be saved.', [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => navigation.dispatch(event.data.action),
        },
      ]);
    });
  }, [navigation, shouldAsk]);

  const handleSubmit = (): void => {
    if (isSubmitting.current || update.isPending || !hasChanges) return;
    const input = updateGarmentSchema
      .pick({ name: true, category: true, style: true })
      .safeParse(changes);
    if (!input.success) {
      setNameError(
        name.trim().length === 0
          ? 'Enter a name. An existing name cannot be cleared.'
          : 'Use 120 characters or fewer.',
      );
      return;
    }
    setNameError(undefined);
    isSubmitting.current = true;
    update.mutate(
      { id: saved.id, input: input.data },
      {
        onSuccess: () => {
          hasSaved.current = true;
          onDone();
        },
        onSettled: () => {
          isSubmitting.current = false;
        },
      },
    );
  };
  const handleEdit = (): void => {
    if (update.isError) update.reset();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Input
          label="Item name"
          value={name}
          editable={!update.isPending}
          error={nameError}
          onChangeText={value => {
            setName(value);
            setNameError(undefined);
            handleEdit();
          }}
        />
        <View style={styles.group}>
          <Text style={styles.label}>Category</Text>
          {category === null ? (
            <Text style={styles.note}>
              Not detected. Choose a category if you know it.
            </Text>
          ) : null}
          <View style={styles.choices}>
            {CATEGORIES.map(option => (
              <Chip
                key={option}
                label={CATEGORY_LABELS[option]}
                selected={category === option}
                disabled={update.isPending}
                onPress={() => {
                  setCategory(option);
                  handleEdit();
                }}
              />
            ))}
          </View>
        </View>
        <View style={styles.group}>
          <Text style={styles.label}>Style</Text>
          {style === null ? (
            <Text style={styles.note}>
              Not detected. You can leave this unchanged.
            </Text>
          ) : null}
          <View style={styles.choices}>
            {STYLES.map(option => (
              <Chip
                key={option}
                label={STYLE_LABELS[option]}
                selected={style === option}
                disabled={update.isPending}
                onPress={() => {
                  setStyle(option);
                  handleEdit();
                }}
              />
            ))}
          </View>
        </View>
        {update.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeWardrobeError(update.error)}
          </Text>
        ) : null}
        <Button
          title="Save changes"
          onPress={handleSubmit}
          disabled={!hasChanges || update.isPending}
          loading={update.isPending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const useStyles = makeStyles(colours =>
  StyleSheet.create({
    flex: { flex: 1 },
    content: { padding: spacing.lg, gap: spacing.lg },
    group: { gap: spacing.sm },
    label: { ...typography.label, color: colours.text },
    note: { ...typography.bodySmall, color: colours.textSecondary },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    error: { ...typography.caption, color: colours.error },
  }),
);
