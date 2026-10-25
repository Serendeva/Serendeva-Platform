import { useEffect, type ReactElement } from 'react';
import {
  NavigationContainer,
  type LinkingOptions,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { env } from '../infrastructure/env/env';
import { AuthNavigator } from './AuthNavigator';
import { BootSplash } from './BootSplash';
import { navigationRef } from './navigationRef';
import type { ConsentResumeTarget } from './consent';
import { TabNavigator, type TabParamList } from './TabNavigator';
import { useNavigationTheme } from './theme';
import {
  bootstrapSession,
  useAuthStore,
} from '../../features/auth/store/auth.store';
import { ActivityScreen } from '../../features/activity';
import { BodyDataConsentScreen } from '../../features/body-scan/presentation/screens/BodyDataConsentScreen';
import { BodyMeasurementsScreen } from '../../features/body-scan/presentation/screens/BodyMeasurementsScreen';
import { BodyScanCameraScreen } from '../../features/body-scan/presentation/screens/BodyScanCameraScreen';
import { BodyScanIntroScreen } from '../../features/body-scan/presentation/screens/BodyScanIntroScreen';
import { BodyScanResultScreen } from '../../features/body-scan/presentation/screens/BodyScanResultScreen';
import { ChangePasswordScreen } from '../../features/profile/screens/ChangePasswordScreen';
import { OnboardingGate, OnboardingScreen } from '../../features/onboarding';
import { StylePreferencesScreen } from '../../features/style-preferences';
import { EditProfileScreen } from '../../features/profile/screens/EditProfileScreen';
import { DeleteAccountScreen } from '../../features/profile/screens/DeleteAccountScreen';
import { NotificationBanner } from '../../features/notifications/components/NotificationBanner';
import { PushBridge } from '../../features/notifications/components/PushBridge';
import { RealtimeBridge } from '../../features/notifications/components/RealtimeBridge';
import { EventFormScreen } from '../../features/calendar/presentation/screens/EventFormScreen';
import { PlanOutfitScreen } from '../../features/calendar/presentation/screens/PlanOutfitScreen';
import { ResetPasswordScreen } from '../../features/auth/screens/ResetPasswordScreen';
import { VerifyEmailScreen } from '../../features/auth/screens/VerifyEmailScreen';
import { AddClothingScreen } from '../../features/wardrobe/screens/AddClothingScreen';
import { EditGarmentScreen } from '../../features/wardrobe/screens/EditGarmentScreen';
import { GarmentDetailScreen } from '../../features/wardrobe/screens/GarmentDetailScreen';
import { InsightsScreen } from '../../features/wardrobe/screens/InsightsScreen';

export type RootStackParamList = {
  Auth: undefined;
  Main: NavigatorScreenParams<TabParamList> | undefined;
  // Pushed over the tabs, so the tab bar is out of the way while looking at one thing.
  GarmentDetail: { garmentId: string };
  EditGarment: { garmentId: string };
  /** How the wardrobe is used; opened from the Wardrobe header. */
  WardrobeInsights: undefined;
  AddClothing: undefined;
  BodyScanIntro: undefined;
  BodyScanCamera: undefined;
  /** "Your avatar": status while being made, then the 3D view. */
  BodyScanResult: undefined;
  /** Asks to use body data; `resume` is where "Allow and continue" goes on to. */
  BodyDataConsent: { resume: ConsentResumeTarget };
  /** Typing in body measurements; a Profile row. Needs body-data consent. */
  BodyMeasurements: undefined;
  /** The same screen on the way to an avatar made from measurements instead of photos. */
  AvatarMeasurements: undefined;
  /** Closing the account; the Profile tab's last row. */
  DeleteAccount: undefined;
  /** Swapping the password while signed in; a Profile row. */
  ChangePassword: undefined;
  /** First run, for a person with nothing yet; opened once by `OnboardingGate`, always skippable. */
  Onboarding: undefined;
  /** Styles to like and colours to avoid; a Profile row. */
  StylePreferences: undefined;
  /** Name and skin tone; opened from the Profile header. */
  EditProfile: undefined;
  /** Adding an event on `day` (`YYYY-MM-DD`), or changing `eventId`. */
  EventForm: { eventId?: string; day?: string };
  /** Choosing a kept outfit for an event; `date` is the day being looked at (`YYYY-MM-DD`). */
  PlanOutfit: { calendarEventId: string; date: string };
  /** What is being made and how earlier jobs ended; a Profile row. */
  Activity: undefined;
  /** Where the emailed reset link lands; its query carries `email` and `token`. */
  ResetPassword: { email?: string; token?: string } | undefined;
  /** Where the emailed verification link lands; its query carries `email` and `token`. */
  VerifyEmail: { email?: string; token?: string } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * The emailed links open the app. Their secret rides in the URL, so production opens only the
 * web origin's verified links (`env.linkPrefixes`), never the custom scheme another app could claim.
 * These two screens sit outside the signed-in/signed-out split, so a link works in either state.
 */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: env.linkPrefixes,
  config: {
    screens: {
      ResetPassword: 'reset-password',
      VerifyEmail: 'verify-email',
    },
  },
};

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
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      linking={linking}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {status === 'authenticated' ? (
          <>
            <Stack.Screen name="Main" component={TabNavigator} />
            <Stack.Screen
              name="GarmentDetail"
              component={GarmentDetailScreen}
            />
            <Stack.Screen name="EditGarment" component={EditGarmentScreen} />
            <Stack.Screen name="WardrobeInsights" component={InsightsScreen} />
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
            <Stack.Screen
              name="BodyMeasurements"
              component={BodyMeasurementsScreen}
            />
            <Stack.Screen
              name="AvatarMeasurements"
              component={BodyMeasurementsScreen}
            />
            <Stack.Screen name="AddClothing" component={AddClothingScreen} />
            <Stack.Screen name="Activity" component={ActivityScreen} />
            <Stack.Screen name="EventForm" component={EventFormScreen} />
            <Stack.Screen name="PlanOutfit" component={PlanOutfitScreen} />
            <Stack.Screen
              name="DeleteAccount"
              component={DeleteAccountScreen}
            />
            <Stack.Screen
              name="ChangePassword"
              component={ChangePasswordScreen}
            />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} />
            <Stack.Screen
              name="Onboarding"
              component={OnboardingScreen}
              // Not dismissed by a swipe; every step has "Skip for now" instead.
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen
              name="StylePreferences"
              component={StylePreferencesScreen}
            />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        )}
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      </Stack.Navigator>
      {status === 'authenticated' ? (
        <>
          <RealtimeBridge />
          <PushBridge />
          <OnboardingGate />
          <NotificationBanner />
        </>
      ) : null}
    </NavigationContainer>
  );
}
