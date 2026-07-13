import { Tabs } from 'expo-router';

export default function TabsLayout() {
  return (
    <Tabs>
      <Tabs.Screen name="wardrobe/index" options={{ title: 'Wardrobe' }} />
      <Tabs.Screen name="outfits/index" options={{ title: 'Outfits' }} />
      <Tabs.Screen name="try-on/index" options={{ title: 'Try-on' }} />
      <Tabs.Screen name="calendar/index" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="profile/index" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
