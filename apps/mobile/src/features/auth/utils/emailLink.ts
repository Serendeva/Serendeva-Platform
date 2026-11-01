import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';

/**
 * Leaves a screen that an emailed link opened (reset password, confirm email): the app when signed
 * in, sign-in when not. It replaces the stack rather than pushing onto it. Such a screen is always
 * registered, so a pushed sign-in screen would leave it underneath: once signed in, that screen would
 * surface again ("Password changed.") instead of the app, and Back from the app would return to it.
 */
export function leaveEmailLinkScreen(
  navigation: Pick<NavigationProp<RootStackParamList>, 'reset'>,
  isAuthenticated: boolean,
): void {
  navigation.reset({
    index: 0,
    routes: [{ name: isAuthenticated ? 'Main' : 'Auth' }],
  });
}
