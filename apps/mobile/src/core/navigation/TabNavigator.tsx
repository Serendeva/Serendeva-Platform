import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { WardrobeScreen } from '../../features/wardrobe/screens/WardrobeScreen';
import { OutfitsScreen } from '../../features/outfits/presentation/screens/OutfitsScreen';
import { TryOnScreen } from '../../features/try-on/presentation/screens/TryOnScreen';
import { CalendarScreen } from '../../features/calendar/screens/CalendarScreen';
import { ProfileScreen } from '../../features/profile/screens/ProfileScreen';

export type TabParamList = {
  Wardrobe: undefined;
  Outfits: undefined;
  TryOn: undefined;
  Calendar: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<TabParamList>();

export function TabNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen
        name="Wardrobe"
        component={WardrobeScreen}
        options={{ tabBarLabel: 'Wardrobe' }}
      />
      <Tab.Screen
        name="Outfits"
        component={OutfitsScreen}
        options={{ tabBarLabel: 'Outfits' }}
      />
      <Tab.Screen
        name="TryOn"
        component={TryOnScreen}
        options={{ tabBarLabel: 'Try On' }}
      />
      <Tab.Screen
        name="Calendar"
        component={CalendarScreen}
        options={{ tabBarLabel: 'Calendar' }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ tabBarLabel: 'Profile' }}
      />
    </Tab.Navigator>
  );
}
