import type { ComponentProps } from 'react';
// Per-family import: the package root would bundle every icon font, not just this one.
import Ionicons from '@expo/vector-icons/Ionicons';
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

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Filled icon for the open tab, outline for the rest. */
function tabIcon(filled: IconName, outline: IconName) {
  function TabIcon({
    focused,
    color,
    size,
  }: {
    focused: boolean;
    color: string;
    size: number;
  }) {
    return (
      <Ionicons name={focused ? filled : outline} color={color} size={size} />
    );
  }
  return TabIcon;
}

const Tab = createBottomTabNavigator<TabParamList>();

export function TabNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen
        name="Wardrobe"
        component={WardrobeScreen}
        options={{
          tabBarLabel: 'Wardrobe',
          tabBarIcon: tabIcon('shirt', 'shirt-outline'),
        }}
      />
      <Tab.Screen
        name="Outfits"
        component={OutfitsScreen}
        options={{
          tabBarLabel: 'Outfits',
          tabBarIcon: tabIcon('sparkles', 'sparkles-outline'),
        }}
      />
      <Tab.Screen
        name="TryOn"
        component={TryOnScreen}
        options={{
          tabBarLabel: 'Try On',
          tabBarIcon: tabIcon('body', 'body-outline'),
        }}
      />
      <Tab.Screen
        name="Calendar"
        component={CalendarScreen}
        options={{
          tabBarLabel: 'Calendar',
          tabBarIcon: tabIcon('calendar', 'calendar-outline'),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: tabIcon('person-circle', 'person-circle-outline'),
        }}
      />
    </Tab.Navigator>
  );
}
