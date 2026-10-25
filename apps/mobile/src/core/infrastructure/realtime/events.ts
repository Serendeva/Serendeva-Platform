import { WS_EVENTS } from '@serendeva/types';

/**
 * Payloads of the server → client events in CONTRACTS_AND_EVENTS.md §5. The event names are
 * shared (`WS_EVENTS` in @serendeva/types); the payload shapes are not there yet, so they are
 * written out here from the registry table.
 */
export interface JobProgressEvent {
  readonly jobId: string;
  readonly type: string;
  readonly progress: number;
  readonly message?: string;
}

export interface JobCompletedEvent {
  readonly jobId: string;
  readonly type: string;
  /** Null for a job that belongs to no single thing (e.g. today's suggestions). */
  readonly entityId: string | null;
  readonly result: unknown;
}

export interface JobFailedEvent {
  readonly jobId: string;
  readonly type: string;
  readonly entityId: string | null;
  readonly error: { readonly code: string; readonly message: string };
}

export interface OutfitSuggestedEvent {
  readonly outfitIds: readonly string[];
  readonly requestType: string;
}

export interface NotificationAction {
  readonly type: string;
  /** Null when the thing is not one (a job without an entity). */
  readonly targetId: string | null;
}

export interface NotificationEvent {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly action?: NotificationAction;
}

export interface RealtimeEvents {
  [WS_EVENTS.JOB_PROGRESS]: JobProgressEvent;
  [WS_EVENTS.JOB_COMPLETED]: JobCompletedEvent;
  [WS_EVENTS.JOB_FAILED]: JobFailedEvent;
  [WS_EVENTS.OUTFIT_SUGGESTED]: OutfitSuggestedEvent;
  [WS_EVENTS.NOTIFICATION]: NotificationEvent;
}

export type RealtimeEventName = keyof RealtimeEvents;

type Check = (value: Record<string, unknown>) => boolean;

const isString = (value: unknown): value is string => typeof value === 'string';

/** A job's `entityId` is nullable (`ProcessingJob.entityId`), as the shared `wsJob*Schema` says. */
const isEntityId = (value: unknown): value is string | null =>
  value === null || isString(value);

const CHECKS: Readonly<Record<RealtimeEventName, Check>> = {
  [WS_EVENTS.JOB_PROGRESS]: v =>
    isString(v.jobId) && isString(v.type) && typeof v.progress === 'number',
  [WS_EVENTS.JOB_COMPLETED]: v =>
    isString(v.jobId) && isString(v.type) && isEntityId(v.entityId),
  [WS_EVENTS.JOB_FAILED]: v =>
    isString(v.jobId) &&
    isString(v.type) &&
    isEntityId(v.entityId) &&
    typeof v.error === 'object' &&
    v.error !== null,
  [WS_EVENTS.OUTFIT_SUGGESTED]: v =>
    Array.isArray(v.outfitIds) && isString(v.requestType),
  [WS_EVENTS.NOTIFICATION]: v =>
    isString(v.id) &&
    isString(v.title) &&
    isString(v.body) &&
    (v.action === undefined ||
      (typeof v.action === 'object' &&
        v.action !== null &&
        isString((v.action as Record<string, unknown>).type) &&
        isString((v.action as Record<string, unknown>).targetId))),
};

/**
 * Whether a payload has the shape its event promises. Events are hints from another
 * service; a malformed one is dropped rather than allowed to crash a screen.
 */
export function isEventPayload<E extends RealtimeEventName>(
  event: E,
  payload: unknown,
): payload is RealtimeEvents[E] {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    CHECKS[event](payload as Record<string, unknown>)
  );
}

export const REALTIME_EVENTS = Object.keys(CHECKS) as RealtimeEventName[];
