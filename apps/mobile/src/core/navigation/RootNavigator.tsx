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

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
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
          <Stack.Screen name="Main" component={TabNavigator} />
        ) : (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
