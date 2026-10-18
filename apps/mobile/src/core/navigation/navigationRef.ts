import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './RootNavigator';

/** Lets code outside a screen (e.g. a tapped notification) navigate. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
