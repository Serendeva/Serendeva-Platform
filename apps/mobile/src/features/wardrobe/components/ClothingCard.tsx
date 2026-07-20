import { View } from 'react-native';

interface ClothingCardProps {
  readonly name: string;
  readonly category: string;
  readonly imageUrl?: string | null;
}

export function ClothingCard({ name, category }: ClothingCardProps) {
  return <View />;
}
