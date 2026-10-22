import { z } from 'zod';
import { WS_EVENTS, wsJobCompletedSchema, type WsEvent } from './contracts';

// Server -> client Socket.io payloads (CONTRACTS_AND_EVENTS.md §5). Platform-only: unlike the job
// payloads in ./contracts.ts these never cross to `serendeva-ai`, so they live outside the
// versioned cross-repo contract. `job:completed` reuses the schema already declared there.

/** Handshake refusal code clients look for in `error.data.code` ("Invalid/expired -> refuse with 4401"). */
export const WS_AUTH_REFUSED_CODE = 4401;

/**
 * Connection-level signals the gateway sends to ONE socket (not user events, not in the versioned
 * job contract). `EVICTED`: this socket is being dropped because its user opened a sixth; a client
 * must NOT auto-reconnect on it (every reconnect would evict another of the user's sockets).
 * Unlike a token-expiry disconnect, which the client answers by reconnecting with a fresh token.
 */
export const WS_CONNECTION_EVENTS = { EVICTED: 'connection:evicted' } as const;

export const wsJobProgressSchema = z.object({
  jobId: z.string(),
  type: z.string(),
  progress: z.number().min(0).max(100),
  message: z.string().optional(),
});
export type WsJobProgress = z.infer<typeof wsJobProgressSchema>;

export const wsJobFailedSchema = z.object({
  jobId: z.string(),
  type: z.string(),
  entityId: z.string().nullable(),
  error: z.object({ code: z.string(), message: z.string() }),
});
export type WsJobFailed = z.infer<typeof wsJobFailedSchema>;

export const wsOutfitSuggestedSchema = z.object({
  outfitIds: z.array(z.string()),
  requestType: z.string(),
});
export type WsOutfitSuggested = z.infer<typeof wsOutfitSuggestedSchema>;

export const wsNotificationSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  action: z.object({ type: z.string(), targetId: z.string() }).optional(),
});
export type WsNotification = z.infer<typeof wsNotificationSchema>;

export const WS_PAYLOAD_SCHEMAS = {
  [WS_EVENTS.JOB_PROGRESS]: wsJobProgressSchema,
  [WS_EVENTS.JOB_COMPLETED]: wsJobCompletedSchema,
  [WS_EVENTS.JOB_FAILED]: wsJobFailedSchema,
  [WS_EVENTS.OUTFIT_SUGGESTED]: wsOutfitSuggestedSchema,
  [WS_EVENTS.NOTIFICATION]: wsNotificationSchema,
} as const;

/** Event name -> payload type, for typed emit/subscribe on either side of the socket. */
export type WsEventPayloads = {
  [E in WsEvent]: z.infer<(typeof WS_PAYLOAD_SCHEMAS)[E]>;
};

/** Whether `value` has the shape the named event promises. Events are hints: malformed ones are dropped. */
export function isRealtimeEventPayload<E extends WsEvent>(
  event: E,
  value: unknown,
): value is WsEventPayloads[E] {
  return WS_PAYLOAD_SCHEMAS[event].safeParse(value).success;
}
