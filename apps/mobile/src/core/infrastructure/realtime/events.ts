import {
  isRealtimeEventPayload,
  WS_PAYLOAD_SCHEMAS,
  type WsEventPayloads,
} from '@serendeva/types';

/** Use the canonical server schemas, including nullable job entity ids. */
export type JobProgressEvent = WsEventPayloads['job:progress'];
export type JobCompletedEvent = WsEventPayloads['job:completed'];
export type JobFailedEvent = WsEventPayloads['job:failed'];
export type OutfitSuggestedEvent = WsEventPayloads['outfit:suggested'];
export type NotificationEvent = WsEventPayloads['notification'];
export type NotificationAction = NonNullable<NotificationEvent['action']>;
export type RealtimeEvents = WsEventPayloads;
export type RealtimeEventName = keyof RealtimeEvents;

/** Malformed events are ignored; event shapes are never redefined by the mobile app. */
export function isEventPayload<E extends RealtimeEventName>(
  event: E,
  payload: unknown,
): payload is RealtimeEvents[E] {
  return isRealtimeEventPayload(event, payload);
}

export const REALTIME_EVENTS = Object.keys(
  WS_PAYLOAD_SCHEMAS,
) as RealtimeEventName[];
