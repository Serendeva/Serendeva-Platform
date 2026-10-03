import { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthNavigator } from './AuthNavigator';
import { BootSplash } from './BootSplash';
import { TabNavigator } from './TabNavigator';
import { navigationTheme } from './theme';
import {
  bootstrapSession,
  useAuthStore,
} from '../../features/auth/store/auth.store';
import { AddClothingScreen } from '../../features/wardrobe/screens/AddClothingScreen';
import { GarmentDetailScreen } from '../../features/wardrobe/screens/GarmentDetailScreen';

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
  // Pushed over the tabs, so the tab bar is out of the way while looking at one thing.
  GarmentDetail: { garmentId: string };
  AddClothing: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const status = useAuthStore(s => s.status);

  useEffect(() => {
    void bootstrapSession();
  }, []);

  // Until the stored session is checked we do not know which stack to show; rendering
  // either one first would flash the wrong screen at a returning user.
  if (status === 'bootstrapping') return <BootSplash />;

  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {status === 'authenticated' ? (
          <>
            <Stack.Screen name="Main" component={TabNavigator} />
            <Stack.Screen
              name="GarmentDetail"
              component={GarmentDetailScreen}
              options={{
                headerShown: true,
                title: 'Item',
                headerBackTitle: 'Wardrobe',
              }}
            />
            <Stack.Screen
              name="AddClothing"
              component={AddClothingScreen}
              options={{
                headerShown: true,
                title: 'Add clothing',
                presentation: 'modal',
              }}
            />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
