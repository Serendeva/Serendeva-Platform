import type { ReactElement } from 'react';
import { View, Text } from 'react-native';

interface TryOnResultCardProps {
  readonly garmentName?: string;
  readonly status?: 'processing' | 'ready' | 'failed';
}

export function TryOnResultCard({
  garmentName,
  status,
}: TryOnResultCardProps): ReactElement {
  return (
    <View>
      <Text>{garmentName ?? 'Garment'}</Text>
      <Text>Status: {status ?? 'processing'}</Text>
    </View>
  );
}
