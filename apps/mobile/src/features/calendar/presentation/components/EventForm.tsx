import { useState, type ReactElement } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { OCCASION } from '@serendeva/types';
import {
  Button,
  Chip,
  Input,
  makeStyles,
  ScreenHeader,
  spacing,
  typography,
} from '../../../../design-system';
import { occasionLabel } from '../../../outfits';
import type { EventDraft } from '../../domain/entities/CalendarEvent';
import { useDeleteEvent, useSaveEvent } from '../hooks/useCalendar';
import {
  DRESS_CODE_MAX_LENGTH,
  draftProblems,
  LOCATION_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  withAllDay,
  withEnd,
  withEndTime,
  withStartDate,
  withStartTime,
} from '../utils/draft';
import { describeCalendarError } from '../utils/errors';
import { DateTimeField } from './DateTimeField';

interface EventFormProps {
  readonly initial: EventDraft;
  /** The event being changed; absent when adding one. */
  readonly eventId?: string;
  /** Called after the event is saved or deleted. */
  readonly onDone: () => void;
  readonly onBack: () => void;
}

const OCCASIONS = Object.values(OCCASION);

/** Adding an event of the person's own, or changing one. */
export function EventForm({
  initial,
  eventId,
  onDone,
  onBack,
}: EventFormProps): ReactElement {
  const styles = useStyles();
  const [draft, setDraft] = useState<EventDraft>(initial);
  // Problems are shown once the person has tried to save, not while they are still typing.
  const [hasTried, setHasTried] = useState(false);
  const save = useSaveEvent();
  const remove = useDeleteEvent();

  const problems = draftProblems(draft);
  const isEditing = eventId !== undefined;

  const handleSave = () => {
    setHasTried(true);
    if (problems.title || problems.end || save.isPending) return;
    save.mutate({ eventId, draft }, { onSuccess: onDone });
  };

  const handleDelete = () => {
    if (eventId === undefined) return;
    Alert.alert(
      `Delete ${draft.title.trim() || 'this event'}?`,
      'It will be removed from your calendar, with any outfit planned for it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => remove.mutate(eventId, { onSuccess: onDone }),
        },
      ],
    );
  };

  const error = save.error ?? remove.error;

  return (
    <>
      <ScreenHeader
        title={isEditing ? 'Edit event' : 'New event'}
        onBack={onBack}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Input
            label="Title"
            value={draft.title}
            onChangeText={title => setDraft(current => ({ ...current, title }))}
            maxLength={TITLE_MAX_LENGTH}
            autoCapitalize="sentences"
            returnKeyType="done"
            error={hasTried ? problems.title : undefined}
          />

          <DateTimeField
            label="Date"
            mode="date"
            value={draft.startsAt}
            onChange={date => setDraft(current => withStartDate(current, date))}
            testID="event-date"
          />
          <View style={styles.row}>
            <Chip
              label="All day"
              selected={draft.isAllDay}
              onPress={() =>
                setDraft(current => withAllDay(current, !current.isAllDay))
              }
            />
          </View>
          {draft.isAllDay ? null : (
            <>
              <DateTimeField
                label="Starts"
                mode="time"
                value={draft.startsAt}
                onChange={clock =>
                  setDraft(current => withStartTime(current, clock))
                }
                testID="event-start-time"
              />
              <View style={styles.row}>
                <Chip
                  label={draft.endsAt === null ? 'Add end time' : 'No end time'}
                  selected={false}
                  onPress={() =>
                    setDraft(current =>
                      withEnd(current, current.endsAt === null),
                    )
                  }
                />
              </View>
              {draft.endsAt === null ? null : (
                <View>
                  <DateTimeField
                    label="Ends"
                    mode="time"
                    value={draft.endsAt}
                    onChange={clock =>
                      setDraft(current => withEndTime(current, clock))
                    }
                    testID="event-end-time"
                  />
                  {hasTried && problems.end ? (
                    <Text style={styles.error} accessibilityRole="alert">
                      {problems.end}
                    </Text>
                  ) : null}
                </View>
              )}
            </>
          )}

          <Input
            label="Location (optional)"
            value={draft.location ?? ''}
            onChangeText={text =>
              setDraft(current => ({
                ...current,
                location: text === '' ? null : text,
              }))
            }
            maxLength={LOCATION_MAX_LENGTH}
            returnKeyType="done"
          />
          <Input
            label="Dress code (optional)"
            value={draft.dressCode ?? ''}
            onChangeText={text =>
              setDraft(current => ({
                ...current,
                dressCode: text === '' ? null : text,
              }))
            }
            maxLength={DRESS_CODE_MAX_LENGTH}
            returnKeyType="done"
          />

          <Text style={styles.sectionLabel}>What is it for? (optional)</Text>
          <View style={styles.chips}>
            {OCCASIONS.map(occasion => (
              <Chip
                key={occasion}
                label={occasionLabel(occasion)}
                selected={draft.occasion === occasion}
                onPress={() =>
                  setDraft(current => ({
                    ...current,
                    occasion: current.occasion === occasion ? null : occasion,
                  }))
                }
              />
            ))}
          </View>

          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeCalendarError(error)}
            </Text>
          ) : null}

          <Button
            title={isEditing ? 'Save changes' : 'Save event'}
            onPress={handleSave}
            loading={save.isPending}
          />
          {isEditing ? (
            <Button
              title="Delete event"
              variant="danger"
              onPress={handleDelete}
              loading={remove.isPending}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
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
    row: {
      flexDirection: 'row',
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    sectionLabel: {
      ...typography.label,
      color: colours.textSecondary,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
