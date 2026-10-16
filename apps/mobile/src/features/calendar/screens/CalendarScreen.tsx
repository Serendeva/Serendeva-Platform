import { View } from 'react-native';
import { EventCard } from '../components/EventCard';

export function CalendarScreen() {
  return (
    <View style={{ flex: 1, padding: 20 }}>
      <EventCard
        title="Wedding Event"
        date="08 November 2026"
        location="Colombo"
        dressCode="Formal"
      />
    </View>
  );
}
