import { describe, expect, it } from 'vitest';
import { JOB_TYPES } from '../contracts';
import { JOB_NOTIFICATION_COPY } from '../notification-copy';
import { registerPushTokenSchema, unregisterPushTokenSchema } from '../push';

const TOKEN = 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]';

describe('push token schemas', () => {
  it('accepts an Expo push token and a platform', () => {
    expect(registerPushTokenSchema.safeParse({ token: TOKEN, platform: 'IOS' }).success).toBe(true);
    expect(
      registerPushTokenSchema.safeParse({
        token: 'ExpoPushToken[abcdefghij1234]',
        platform: 'ANDROID',
      }).success,
    ).toBe(true);
  });

  it.each([
    'abc',
    '',
    'ExponentPushToken[]',
    'ExponentPushToken[short]',
    'ExponentPushToken[has space inside it]',
    'FCMToken[xxxxxxxxxxxxxxxxxxxxxx]',
  ])('refuses %j', (token) => {
    expect(registerPushTokenSchema.safeParse({ token, platform: 'IOS' }).success).toBe(false);
    expect(unregisterPushTokenSchema.safeParse({ token }).success).toBe(false);
  });

  it('refuses an unknown platform and any extra key', () => {
    expect(registerPushTokenSchema.safeParse({ token: TOKEN, platform: 'WEB' }).success).toBe(
      false,
    );
    expect(
      registerPushTokenSchema.safeParse({ token: TOKEN, platform: 'IOS', userId: 'someone' })
        .success,
    ).toBe(false);
    expect(unregisterPushTokenSchema.safeParse({ token: TOKEN, platform: 'IOS' }).success).toBe(
      false,
    );
  });
});

describe('job notification copy', () => {
  it('has words for the three job types a person waits on', () => {
    for (const type of [
      JOB_TYPES.GARMENT_PROCESS,
      JOB_TYPES.AVATAR_GENERATE,
      JOB_TYPES.AVATAR_RENDER_TRY_ON,
    ]) {
      const copy = JOB_NOTIFICATION_COPY[type];
      expect(copy?.completed.title).toBeTruthy();
      expect(copy?.failed.body).toBeTruthy();
    }
  });

  it('pushes a garment only when it fails: a push for every upload would be noise', () => {
    expect(JOB_NOTIFICATION_COPY[JOB_TYPES.GARMENT_PROCESS]?.pushOn).toEqual(['failed']);
    expect(JOB_NOTIFICATION_COPY[JOB_TYPES.AVATAR_GENERATE]?.pushOn).toEqual([
      'completed',
      'failed',
    ]);
  });
});
