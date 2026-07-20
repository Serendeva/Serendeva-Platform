import { View, Text } from 'react-native';

interface OutfitCardProps {
  readonly name?: string;
  readonly matchScore?: number;
}

export function OutfitCard({ name, matchScore }: OutfitCardProps) {
  return (
    <View>
      <Text>{name ?? 'Untitled Outfit'}</Text>
      {matchScore != null && <Text>Score: {matchScore}</Text>}
    </View>
  );
}
