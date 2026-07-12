import { Text, View } from 'react-native';

export default function Index() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <Text style={{ fontSize: 20, fontWeight: '600' }}>Séréndeva</Text>
      <Text>Mobile scaffold is running.</Text>
      <Text style={{ opacity: 0.6 }}>Placeholder — UI pending design.</Text>
    </View>
  );
}
