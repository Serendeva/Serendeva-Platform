import type { ReactElement } from 'react';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
// Per-icon imports: the package root would bundle every icon, not just these.
import Calendar from 'lucide-react-native/icons/calendar';
import PersonStanding from 'lucide-react-native/icons/person-standing';
import Shirt from 'lucide-react-native/icons/shirt';
import Sparkles from 'lucide-react-native/icons/sparkles';
import User from 'lucide-react-native/icons/user';
import { TabBar, type TabBarItem } from '../../design-system';
import { WardrobeScreen } from '../../features/wardrobe/screens/WardrobeScreen';
import { OutfitsScreen } from '../../features/outfits/presentation/screens/OutfitsScreen';
import { TryOnScreen } from '../../features/try-on/presentation/screens/TryOnScreen';
import { CalendarScreen } from '../../features/calendar/presentation/screens/CalendarScreen';
import { ProfileScreen } from '../../features/profile/screens/ProfileScreen';

export type TabParamList = {
  Wardrobe: undefined;
  Outfits: undefined;
  /** `outfitId`: an outfit to show on the avatar, chosen from the Outfits tab. */
  TryOn: { outfitId?: string } | undefined;
  Calendar: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<TabParamList>();

/** What each tab shows. The route stays `TryOn` (deep links); only its label is "Avatar". */
const TAB_ITEMS: Record<keyof TabParamList, Omit<TabBarItem, 'key'>> = {
  Wardrobe: { label: 'Wardrobe', icon: Shirt },
  Outfits: { label: 'Outfits', icon: Sparkles },
  TryOn: { label: 'Avatar', icon: PersonStanding },
  Calendar: { label: 'Calendar', icon: Calendar },
  Profile: { label: 'Profile', icon: User },
};

/**
 * Hands the navigator's state to the kit `TabBar`, and turns a tap into a tab press and a
 * long press into a tab long press, as the default tab bar does. This bar draws only `TAB_ITEMS`:
 * per-screen `tabBarLabel` / `tabBarBadge` options are ignored.
 */
export function renderTabBar({
  state,
  navigation,
}: BottomTabBarProps): ReactElement {
  const items = state.routes.map(route => ({
    key: route.key,
    ...TAB_ITEMS[route.name as keyof TabParamList],
  }));

  return (
    <TabBar
      items={items}
      activeKey={state.routes[state.index]?.key ?? ''}
      onSelect={key => {
        const event = navigation.emit({
          type: 'tabPress',
          target: key,
          canPreventDefault: true,
        });
        const route = state.routes.find(r => r.key === key);
        if (
          route &&
          key !== state.routes[state.index]?.key &&
          !event.defaultPrevented
        ) {
          navigation.navigate(route.name, route.params);
        }
      }}
      onLongPress={key =>
        navigation.emit({ type: 'tabLongPress', target: key })
      }
    />
  );
}

export function TabNavigator(): ReactElement {
  return (
    <Tab.Navigator tabBar={renderTabBar} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Wardrobe" component={WardrobeScreen} />
      <Tab.Screen name="Outfits" component={OutfitsScreen} />
      <Tab.Screen name="TryOn" component={TryOnScreen} />
      <Tab.Screen name="Calendar" component={CalendarScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
