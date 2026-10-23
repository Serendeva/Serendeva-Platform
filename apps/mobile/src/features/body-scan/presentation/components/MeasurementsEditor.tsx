import { useRef, useState, type ReactElement } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import {
  Button,
  Input,
  makeStyles,
  MIN_TOUCH_TARGET,
  PrivacyNote,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import {
  fieldLabel,
  METRIC_FIELDS,
  type BodyMetrics,
  type MetricKey,
} from '../../domain/entities/BodyMetrics';
import {
  EMPTY_DRAFT,
  planChanges,
  toDraft,
  type MetricsDraft,
} from '../../domain/entities/BodyMetricsDraft';
import { useCreateAvatarFromMeasurements } from '../hooks/useAvatar';
import {
  useDeleteBodyMetrics,
  useSaveBodyMetrics,
} from '../hooks/useBodyMetrics';
import { confirmDeleteMeasurements } from '../utils/confirmDeleteMeasurements';
import { describeBodyMetricsError } from '../utils/bodyMetricsErrors';
import { describeMeasurementAvatarError } from '../utils/avatarErrors';
import { MeasurementsSummary } from './MeasurementsSummary';

interface MeasurementsEditorProps {
  /** What is saved now; null if nothing is. */
  readonly saved: BodyMetrics | null;
  /** On the way to an avatar: the action makes one from the measurements. */
  readonly isForAvatar: boolean;
  readonly onBack: () => void;
  /** The avatar is being made: carry on to where it is shown. */
  readonly onAvatarStarted: () => void;
}

const PRIVACY =
  'Your measurements stay private. They are never shared with stores.';

const CHEVRON_SIZE = 20;
const CHEVRON_STROKE = 1.5;

const PRIMARY = METRIC_FIELDS.filter(field => field.group === 'primary');
const MORE = METRIC_FIELDS.filter(field => field.group === 'more');

type Notice = 'saved' | 'deleted' | 'unchanged' | 'empty' | null;

const NOTICES = {
  saved: 'Saved.',
  deleted: 'Your measurements were deleted.',
  unchanged: 'Nothing new to save.',
  empty: 'Add at least one measurement.',
} as const;

/**
 * Typing in measurements (cm; kg for weight). On the way to an avatar it can also confirm
 * what is saved and make the avatar from it, with no photos.
 */
export function MeasurementsEditor({
  saved,
  isForAvatar,
  onBack,
  onAvatarStarted,
}: MeasurementsEditorProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const save = useSaveBodyMetrics(
    isForAvatar ? 'AvatarMeasurements' : 'BodyMeasurements',
  );
  const remove = useDeleteBodyMetrics();
  const createAvatar = useCreateAvatarFromMeasurements();

  const [draft, setDraft] = useState<MetricsDraft>(() => toDraft(saved));
  // Errors show once the person has left a field, not while a number is still being typed.
  const [touched, setTouched] = useState<ReadonlySet<MetricKey>>(new Set());
  const [isMoreOpen, setIsMoreOpen] = useState(() =>
    MORE.some(field => draft[field.key] !== ''),
  );
  const [isEditing, setIsEditing] = useState(saved === null);
  const [notice, setNotice] = useState<Notice>(null);
  // A second tap before the first has re-rendered the button as busy must not send a second request.
  const isSending = useRef(false);

  const { changes, errors } = planChanges(draft, saved);
  const hasChanges = Object.keys(changes).length > 0;
  const isValid = Object.keys(errors).length === 0;
  const isBusy = save.isPending || remove.isPending || createAvatar.isPending;
  const hasErrorInMore = MORE.some(field => errors[field.key] !== undefined);
  const isMoreShown = isMoreOpen || hasErrorInMore;

  const handleEdit = (key: MetricKey, text: string): void => {
    setDraft(current => ({ ...current, [key]: text }));
    setNotice(null);
    save.reset();
    remove.reset();
  };
  const handleBlur = (key: MetricKey): void =>
    setTouched(current => new Set(current).add(key));

  const handleSaved = (metrics: BodyMetrics): void => {
    setDraft(toDraft(metrics));
    setTouched(new Set());
  };

  // Pressing the button is when every mistake is pointed out, in fields not yet left too; a form
  // that cannot be sent says why instead of being switched off (DESIGN_SYSTEM.md §6).
  const handleBlocked = (): void => {
    setTouched(new Set(METRIC_FIELDS.map(field => field.key)));
  };

  const handleSave = (): void => {
    if (isBusy || isSending.current) return;
    if (!isValid) return handleBlocked();
    if (!hasChanges) return setNotice(saved === null ? 'empty' : 'unchanged');
    isSending.current = true;
    save.mutate(changes, {
      onSuccess: metrics => {
        handleSaved(metrics);
        setNotice('saved');
      },
      onSettled: () => {
        isSending.current = false;
      },
    });
  };

  const handleMakeAvatar = (): void => {
    if (isBusy || isSending.current) return;
    if (!isValid) return handleBlocked();
    if (!hasChanges && saved === null) return setNotice('empty');
    isSending.current = true;
    const done = (): void => {
      isSending.current = false;
    };
    const start = (metrics: BodyMetrics): void =>
      createAvatar.mutate(metrics, {
        onSuccess: onAvatarStarted,
        onSettled: done,
      });
    if (!hasChanges && saved !== null) {
      start(saved);
      return;
    }
    // What was typed is saved first, so the avatar is made from it. If the avatar then fails,
    // the measurements stay saved and the next try only asks for the avatar.
    save.mutate(changes, {
      onSuccess: metrics => {
        handleSaved(metrics);
        setIsEditing(false);
        start(metrics);
      },
      onError: done,
    });
  };

  const handleDelete = (): void =>
    confirmDeleteMeasurements(() => {
      if (isBusy || isSending.current) return;
      isSending.current = true;
      remove.mutate(undefined, {
        onSuccess: () => {
          setDraft(EMPTY_DRAFT);
          setTouched(new Set());
          setNotice('deleted');
        },
        onSettled: () => {
          isSending.current = false;
        },
      });
    });

  const failure = createAvatar.isError
    ? describeMeasurementAvatarError(createAvatar.error)
    : save.isError
      ? describeBodyMetricsError(save.error)
      : remove.isError
        ? describeBodyMetricsError(remove.error)
        : null;
  const errorLine =
    failure === null ? null : (
      <Text style={styles.error} accessibilityRole="alert">
        {failure}
      </Text>
    );

  const header = <ScreenHeader title="Body measurements" onBack={onBack} />;

  if (isForAvatar && saved !== null && !isEditing) {
    return (
      <Screen edges={['top']}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.line}>We’ll make your avatar from these.</Text>
          <MeasurementsSummary metrics={saved} />
          <PrivacyNote>{PRIVACY}</PrivacyNote>
          {errorLine}
          <Button
            title="Make my avatar"
            onPress={handleMakeAvatar}
            loading={createAvatar.isPending}
          />
          <Button
            title="Edit"
            accessibilityLabel="Edit my measurements"
            variant="ghost"
            onPress={() => {
              createAvatar.reset();
              setIsEditing(true);
            }}
            disabled={isBusy}
          />
        </ScrollView>
      </Screen>
    );
  }

  const renderField = (field: (typeof METRIC_FIELDS)[number]): ReactElement => (
    <Input
      key={field.key}
      label={fieldLabel(field)}
      value={draft[field.key]}
      onChangeText={text => handleEdit(field.key, text)}
      onBlur={() => handleBlur(field.key)}
      error={touched.has(field.key) ? errors[field.key] : undefined}
      keyboardType="decimal-pad"
      returnKeyType="next"
    />
  );

  return (
    <Screen edges={['top']}>
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.line}>
            {isForAvatar
              ? 'We’ll make your avatar from your measurements. Add as many as you know, in centimetres and kilograms.'
              : 'Add what you know, in centimetres and kilograms. Every measurement is optional.'}
          </Text>
          <PrivacyNote>{PRIVACY}</PrivacyNote>

          {PRIMARY.map(renderField)}

          <Pressable
            onPress={() => setIsMoreOpen(open => !open)}
            accessibilityRole="button"
            accessibilityLabel={
              isMoreShown ? 'Fewer measurements' : 'More measurements'
            }
            accessibilityState={{ expanded: isMoreShown }}
            style={({ pressed }) => [styles.more, pressed && styles.pressed]}
          >
            <Text style={styles.moreLabel}>
              {isMoreShown ? 'Fewer measurements' : 'More measurements'}
            </Text>
            {isMoreShown ? (
              <ChevronUp
                color={colours.text}
                size={CHEVRON_SIZE}
                strokeWidth={CHEVRON_STROKE}
              />
            ) : (
              <ChevronDown
                color={colours.text}
                size={CHEVRON_SIZE}
                strokeWidth={CHEVRON_STROKE}
              />
            )}
          </Pressable>
          {isMoreShown ? (
            <View style={styles.group}>{MORE.map(renderField)}</View>
          ) : null}

          {notice !== null ? (
            <Text
              style={notice === 'empty' ? styles.error : styles.notice}
              accessibilityLiveRegion="polite"
            >
              {NOTICES[notice]}
            </Text>
          ) : null}
          {errorLine}

          {isForAvatar ? (
            <Button
              title={
                hasChanges || saved === null
                  ? 'Save and make my avatar'
                  : 'Make my avatar'
              }
              onPress={handleMakeAvatar}
              loading={save.isPending || createAvatar.isPending}
            />
          ) : (
            <Button
              title="Save"
              onPress={handleSave}
              loading={save.isPending}
            />
          )}
          {!isForAvatar && saved !== null ? (
            <Button
              title="Delete my measurements"
              variant="danger"
              onPress={handleDelete}
              disabled={isBusy}
              loading={remove.isPending}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    content: {
      padding: spacing.lg,
      gap: spacing.md,
    },
    line: {
      ...typography.body,
      color: colours.textSecondary,
    },
    group: {
      gap: spacing.md,
    },
    more: {
      minHeight: MIN_TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    pressed: {
      opacity: 0.7,
    },
    moreLabel: {
      ...typography.body,
      fontWeight: '600',
      color: colours.text,
    },
    notice: {
      ...typography.body,
      color: colours.success,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
