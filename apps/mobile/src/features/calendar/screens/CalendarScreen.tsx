import { View } from 'react-native';
import { EmptyState, Screen, ScreenHeader } from '../../../design-system';

/**
 * Placeholder until the calendar is wired to the calendar API (its backend is in review).
 * It used to show a hard-coded sample event, which read as real data; this says what is
 * coming instead.
 */
export function CalendarScreen() {
  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Calendar" />
      <View style={{ flex: 1 }}>
        <EmptyState
          title="Your plans will appear here"
          message="Soon you’ll be able to add events and connect Google Calendar, so outfit ideas can fit your day."
        />
      </View>
    </Screen>
  );
}
