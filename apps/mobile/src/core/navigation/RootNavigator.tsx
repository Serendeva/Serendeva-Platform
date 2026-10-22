import { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthNavigator } from './AuthNavigator';
import { BootSplash } from './BootSplash';
import { navigationRef } from './navigationRef';
import type { ConsentResumeTarget } from './consent';
import { TabNavigator } from './TabNavigator';
import { navigationTheme } from './theme';
import {
  bootstrapSession,
  useAuthStore,
} from '../../features/auth/store/auth.store';
import { BodyDataConsentScreen } from '../../features/body-scan/presentation/screens/BodyDataConsentScreen';
import { BodyScanCameraScreen } from '../../features/body-scan/presentation/screens/BodyScanCameraScreen';
import { BodyScanIntroScreen } from '../../features/body-scan/presentation/screens/BodyScanIntroScreen';
import { BodyScanResultScreen } from '../../features/body-scan/presentation/screens/BodyScanResultScreen';
import { NotificationBanner } from '../../features/notifications/components/NotificationBanner';
import { RealtimeBridge } from '../../features/notifications/components/RealtimeBridge';
import { AddClothingScreen } from '../../features/wardrobe/screens/AddClothingScreen';
import { GarmentDetailScreen } from '../../features/wardrobe/screens/GarmentDetailScreen';

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
  // Pushed over the tabs, so the tab bar is out of the way while looking at one thing.
  GarmentDetail: { garmentId: string };
  AddClothing: undefined;
  BodyScanIntro: undefined;
  BodyScanCamera: undefined;
  /** "Your avatar": status while being made, then the 3D view. */
  BodyScanResult: undefined;
  /** Asks to use body data; `resume` is where "Allow and continue" goes on to. */
  BodyDataConsent: { resume: ConsentResumeTarget };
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
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>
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
              name="BodyScanIntro"
              component={BodyScanIntroScreen}
              options={{ headerShown: true, title: 'Avatar' }}
            />
            <Stack.Screen
              name="BodyScanCamera"
              component={BodyScanCameraScreen}
              options={{ headerShown: true, title: 'Body photos' }}
            />
            <Stack.Screen
              name="BodyScanResult"
              component={BodyScanResultScreen}
              options={{ headerShown: true, title: 'Your avatar' }}
            />
            <Stack.Screen
              name="BodyDataConsent"
              component={BodyDataConsentScreen}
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
      {status === 'authenticated' ? (
        <>
          <RealtimeBridge />
          <NotificationBanner />
        </>
      ) : null}
    </NavigationContainer>
  );
}
