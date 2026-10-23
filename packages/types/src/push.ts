import { z } from 'zod';

// Push notifications (CONTRACTS_AND_EVENTS.md §5.5): the registry of phones that may be pushed to.

export const PUSH_PLATFORM = {
  IOS: 'IOS',
  ANDROID: 'ANDROID',
} as const;
export type PushPlatform = (typeof PUSH_PLATFORM)[keyof typeof PUSH_PLATFORM];

/** One account can have this many phones registered; registering another drops the oldest. */
export const MAX_PUSH_TOKENS_PER_USER = 10;

/** `ExponentPushToken[...]` (older SDKs: `ExpoPushToken[...]`), as `expo-notifications` returns it. */
export const EXPO_PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

const expoPushTokenSchema = z.string().regex(EXPO_PUSH_TOKEN_PATTERN, 'must be an Expo push token');

/** `POST /notifications/push-tokens`. Registering a token another account holds moves it to the caller. */
export const registerPushTokenSchema = z
  .object({
    token: expoPushTokenSchema,
    platform: z.nativeEnum(PUSH_PLATFORM),
  })
  .strict();
export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;

/** `DELETE /notifications/push-tokens`. The token travels in the body: a URL would end up in access logs. */
export const unregisterPushTokenSchema = z.object({ token: expoPushTokenSchema }).strict();
export type UnregisterPushTokenInput = z.infer<typeof unregisterPushTokenSchema>;

/** What a push message says and where tapping it goes. Never names garments or carries body data. */
export interface PushMessage {
  readonly title: string;
  readonly body: string;
  /** Opaque to the phone's lock screen; the app reads it on tap (`routeForAction`). */
  readonly data: { readonly type: string; readonly targetId: string | null };
}
