import {
  foregroundBehaviour,
  parsePushTarget,
  toPushPermission,
} from '../../../src/core/capabilities/notifications/push';

describe('toPushPermission', () => {
  it('is granted when the phone says so', () => {
    expect(
      toPushPermission({ granted: true, canAskAgain: true, status: 'granted' }),
    ).toBe('granted');
  });

  it('is undetermined before the first question, and while the phone will still ask again', () => {
    expect(
      toPushPermission({
        granted: false,
        canAskAgain: true,
        status: 'undetermined',
      }),
    ).toBe('undetermined');
    // Android: refused once, the prompt can still come back.
    expect(
      toPushPermission({ granted: false, canAskAgain: true, status: 'denied' }),
    ).toBe('undetermined');
  });

  it('is denied once the phone will not ask again: only Settings can change it', () => {
    expect(
      toPushPermission({
        granted: false,
        canAskAgain: false,
        status: 'denied',
      }),
    ).toBe('denied');
  });
});

describe('foregroundBehaviour', () => {
  it('shows nothing while the live connection is up: it already shows a banner for the same event', () => {
    expect(foregroundBehaviour(true)).toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it('lets the phone show the push when the live connection is down', () => {
    expect(foregroundBehaviour(false)).toMatchObject({
      shouldShowBanner: true,
      shouldShowList: true,
    });
  });
});

describe('parsePushTarget', () => {
  it('reads the type and the id the API sends', () => {
    expect(parsePushTarget({ type: 'avatar', targetId: 'av_1' })).toEqual({
      type: 'avatar',
      targetId: 'av_1',
    });
    expect(parsePushTarget({ type: 'outfits', targetId: null })).toEqual({
      type: 'outfits',
      targetId: null,
    });
  });

  it.each([
    undefined,
    null,
    'text',
    {},
    { type: '' },
    { type: 5, targetId: 'x' },
    { type: 'avatar', targetId: 5 },
  ])('ignores %j: not something we sent', data => {
    expect(parsePushTarget(data)).toBeNull();
  });
});
