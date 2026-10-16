import { Text, View } from 'react-native';

type EventCardProps = {
  title: string;
  date: string;
  location?: string;
  dressCode?: string;
};

export function EventCard({
  title,
  date,
  location,
  dressCode,
}: EventCardProps) {
  return (
    <View
      style={{
        padding: 16,
        marginVertical: 8,
        borderRadius: 12,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e5e7eb',
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: '600',
        }}
      >
        {title}
      </Text>

      <Text>📅 {date}</Text>

      {location && <Text>📍 {location}</Text>}

      {dressCode && <Text>👔 {dressCode}</Text>}
    </View>
  );
}
