import type { NavigatorScreenParams } from '@react-navigation/native';
import { navigationRef } from '../../navigation/navigationRef';
import type { RootStackParamList } from '../../navigation/RootNavigator';
import type { TabParamList } from '../../navigation/TabNavigator';

export type NotificationRoute =
  | {
      readonly name: 'GarmentDetail';
      readonly params: RootStackParamList['GarmentDetail'];
    }
  | { readonly name: 'BodyScanResult'; readonly params: undefined }
  | { readonly name: 'BodyScanIntro'; readonly params: undefined }
  | { readonly name: 'AddClothing'; readonly params: undefined }
  | {
      readonly name: 'Main';
      readonly params: NavigatorScreenParams<TabParamList>;
    };

/** What a notification points at: from the live connection or from a tapped push. */
interface NotificationTarget {
  readonly type: string;
  readonly targetId: string | null;
}

/**
 * Where tapping a notification goes. Target types follow the API's job entity types
 * (`ProcessingJob.entityType`: "garment", "avatar", "outfit") plus "outfits" for today's
 * suggestions. A target the app does not know simply opens nothing.
 */
export function routeForAction(
  action: NotificationTarget | undefined,
): NotificationRoute | null {
  switch (action?.type) {
    case 'garment':
      return action.targetId
        ? { name: 'GarmentDetail', params: { garmentId: action.targetId } }
        : null;
    case 'avatar':
      return { name: 'BodyScanResult', params: undefined };
    case 'outfit':
      // A try-on that finished: the Avatar tab, on that outfit.
      return {
        name: 'Main',
        params: {
          screen: 'TryOn',
          params: action.targetId ? { outfitId: action.targetId } : undefined,
        },
      };
    case 'outfits':
      return { name: 'Main', params: { screen: 'Outfits' } };
    default:
      return null;
  }
}

const READY_POLL_MS = 100;
const READY_GIVE_UP_MS = 5_000;

/**
 * Goes there. The navigator may not exist yet when a push launched the app, so this waits for it
 * (a short while only) rather than losing the tap.
 */
export function openRoute(route: NotificationRoute, waitedMs = 0): void {
  if (!navigationRef.isReady()) {
    if (waitedMs < READY_GIVE_UP_MS) {
      setTimeout(
        () => openRoute(route, waitedMs + READY_POLL_MS),
        READY_POLL_MS,
      );
    }
    return;
  }
  switch (route.name) {
    case 'GarmentDetail':
      navigationRef.navigate('GarmentDetail', route.params);
      return;
    case 'BodyScanResult':
      navigationRef.navigate('BodyScanResult');
      return;
    case 'BodyScanIntro':
      navigationRef.navigate('BodyScanIntro');
      return;
    case 'AddClothing':
      navigationRef.navigate('AddClothing');
      return;
    case 'Main':
      navigationRef.navigate('Main', route.params);
      return;
  }
}
