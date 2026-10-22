import { useEffect, type ReactElement } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthNavigator } from './AuthNavigator';
import { BootSplash } from './BootSplash';
import { navigationRef } from './navigationRef';
import type { ConsentResumeTarget } from './consent';
import { TabNavigator } from './TabNavigator';
import { useNavigationTheme } from './theme';
import {
  bootstrapSession,
  useAuthStore,
} from '../../features/auth/store/auth.store';
import { BodyDataConsentScreen } from '../../features/body-scan/presentation/screens/BodyDataConsentScreen';
import { BodyScanCameraScreen } from '../../features/body-scan/presentation/screens/BodyScanCameraScreen';
import { BodyScanIntroScreen } from '../../features/body-scan/presentation/screens/BodyScanIntroScreen';
import { BodyScanResultScreen } from '../../features/body-scan/presentation/screens/BodyScanResultScreen';
import { DeleteAccountScreen } from '../../features/profile/screens/DeleteAccountScreen';
import { NotificationBanner } from '../../features/notifications/components/NotificationBanner';
import { RealtimeBridge } from '../../features/notifications/components/RealtimeBridge';
import { EventFormScreen } from '../../features/calendar/presentation/screens/EventFormScreen';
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
  /** Closing the account; the Profile tab's last row. */
  DeleteAccount: undefined;
  /** Adding an event on `day` (`YYYY-MM-DD`), or changing `eventId`. */
  EventForm: { eventId?: string; day?: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator(): ReactElement {
  const status = useAuthStore(s => s.status);
  const navigationTheme = useNavigationTheme();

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
            />
            <Stack.Screen
              name="BodyDataConsent"
              component={BodyDataConsentScreen}
            />
            <Stack.Screen name="AddClothing" component={AddClothingScreen} />
            <Stack.Screen name="EventForm" component={EventFormScreen} />
            <Stack.Screen
              name="DeleteAccount"
              component={DeleteAccountScreen}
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
