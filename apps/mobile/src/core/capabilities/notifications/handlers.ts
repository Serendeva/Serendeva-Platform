import type { NotificationAction } from '../../infrastructure/realtime/events';
import type { RootStackParamList } from '../../navigation/RootNavigator';

export type NotificationRoute =
  | {
      readonly name: 'GarmentDetail';
      readonly params: RootStackParamList['GarmentDetail'];
    }
  | { readonly name: 'BodyScanResult'; readonly params: undefined };

/**
 * Where tapping a notification goes. Action types follow the API's job entity types
 * (`ProcessingJob.entityType`: "garment", "avatar"); the registry does not list them yet.
 * An action the app does not know simply opens nothing.
 */
export function routeForAction(
  action: NotificationAction | undefined,
): NotificationRoute | null {
  switch (action?.type) {
    case 'garment':
      return { name: 'GarmentDetail', params: { garmentId: action.targetId } };
    case 'avatar':
      return { name: 'BodyScanResult', params: undefined };
    default:
      return null;
  }
}
