import { describe, expect, it } from 'vitest';
import { WS_EVENTS } from '../contracts';
import {
  WS_AUTH_REFUSED_CODE,
  WS_CONNECTION_EVENTS,
  isRealtimeEventPayload,
  wsJobFailedSchema,
  wsJobProgressSchema,
  wsNotificationSchema,
  wsOutfitSuggestedSchema,
} from '../realtime';

describe('realtime payload schemas', () => {
  it('accepts a job:progress payload and bounds progress to 0..100', () => {
    expect(wsJobProgressSchema.safeParse({ jobId: 'j', type: 't', progress: 40 }).success).toBe(
      true,
    );
    expect(
      wsJobProgressSchema.safeParse({ jobId: 'j', type: 't', progress: 40, message: 'm' }).success,
    ).toBe(true);
    expect(wsJobProgressSchema.safeParse({ jobId: 'j', type: 't', progress: 101 }).success).toBe(
      false,
    );
    expect(wsJobProgressSchema.safeParse({ jobId: 'j', type: 't', progress: -1 }).success).toBe(
      false,
    );
  });

  it('accepts a job:failed payload with a nullable entityId and a { code, message } error', () => {
    const ok = { jobId: 'j', type: 't', entityId: null, error: { code: 'X', message: 'm' } };
    expect(wsJobFailedSchema.safeParse(ok).success).toBe(true);
    expect(wsJobFailedSchema.safeParse({ ...ok, error: { code: 'X' } }).success).toBe(false);
    expect(wsJobFailedSchema.safeParse({ ...ok, error: null }).success).toBe(false);
  });

  it('accepts an outfit:suggested payload', () => {
    expect(
      wsOutfitSuggestedSchema.safeParse({ outfitIds: ['o1'], requestType: 'DAILY' }).success,
    ).toBe(true);
    expect(
      wsOutfitSuggestedSchema.safeParse({ outfitIds: 'o1', requestType: 'DAILY' }).success,
    ).toBe(false);
  });

  it('accepts a notification with or without an action, and rejects a half-built action', () => {
    const base = { id: 'n1', title: 'T', body: 'B' };
    expect(wsNotificationSchema.safeParse(base).success).toBe(true);
    expect(
      wsNotificationSchema.safeParse({ ...base, action: { type: 'garment', targetId: 'g1' } })
        .success,
    ).toBe(true);
    expect(wsNotificationSchema.safeParse({ ...base, action: { type: 'garment' } }).success).toBe(
      false,
    );
  });
});

describe('isRealtimeEventPayload', () => {
  it('validates job:completed with the contract schema (entityId nullable, result open)', () => {
    expect(
      isRealtimeEventPayload(WS_EVENTS.JOB_COMPLETED, {
        jobId: 'j',
        type: 't',
        entityId: null,
        result: { garmentId: 'g' },
      }),
    ).toBe(true);
    expect(isRealtimeEventPayload(WS_EVENTS.JOB_COMPLETED, { jobId: 'j' })).toBe(false);
  });

  it.each(Object.values(WS_EVENTS))('knows how to validate %s', (event) => {
    expect(() => isRealtimeEventPayload(event, {})).not.toThrow();
    expect(isRealtimeEventPayload(event, {})).toBe(false);
  });

  it.each([null, undefined, 'x', 42, []])('rejects the non-object payload %j', (value) => {
    expect(isRealtimeEventPayload(WS_EVENTS.NOTIFICATION, value)).toBe(false);
  });
});

describe('WS_CONNECTION_EVENTS', () => {
  it('names the eviction signal, which is not a user event and not part of the versioned contract', () => {
    expect(WS_CONNECTION_EVENTS.EVICTED).toBe('connection:evicted');
    expect(Object.values(WS_EVENTS)).not.toContain(WS_CONNECTION_EVENTS.EVICTED);
  });
});

describe('WS_AUTH_REFUSED_CODE', () => {
  it('is the 4401 code the clients look for in a refused handshake', () => {
    expect(WS_AUTH_REFUSED_CODE).toBe(4401);
  });
});
