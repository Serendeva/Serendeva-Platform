import { registerAs } from '@nestjs/config';

/**
 * Whether push notifications are really sent. Off unless the literal `true`, so development and the
 * test runner never reach Expo's servers; production sets `PUSH_ENABLED=true`. `EXPO_ACCESS_TOKEN` is
 * optional: with it set, Expo only accepts sends that carry it ("enhanced security").
 */
export const pushConfig = registerAs('push', () => ({
  enabled: process.env.PUSH_ENABLED === 'true',
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN ?? '',
}));
