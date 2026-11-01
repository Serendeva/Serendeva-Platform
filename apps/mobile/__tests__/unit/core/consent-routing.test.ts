import { queryKeys, ApiClientError } from '@serendeva/api-client';
import { StackActions } from '@react-navigation/native';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { navigationRef } from '../../../src/core/navigation/navigationRef';

const REFUSED = new ApiClientError('CONSENT_REQUIRED', 'consent', 403);

/** Runs a mutation that fails with `error`, through the app's real mutation cache. */
async function failWith(
  error: unknown,
  meta?: {
    consentResume?:
      'BodyScanCamera' | 'BodyMeasurements' | 'AvatarMeasurements';
  },
): Promise<void> {
  const mutation = queryClient.getMutationCache().build(queryClient, {
    mutationFn: async () => {
      throw error;
    },
    meta,
  });
  await mutation.execute(undefined).catch(() => undefined);
}

describe('routing a CONSENT_REQUIRED refusal to the consent screen', () => {
  let dispatch: jest.SpyInstance;
  let invalidate: jest.SpyInstance;
  let currentRoute: string | undefined;
  let ready: boolean;

  beforeEach(() => {
    currentRoute = 'BodyScanCamera';
    ready = true;
    dispatch = jest
      .spyOn(navigationRef, 'dispatch')
      .mockImplementation(() => undefined);
    jest.spyOn(navigationRef, 'isReady').mockImplementation(() => ready);
    jest
      .spyOn(navigationRef, 'getCurrentRoute')
      .mockImplementation(() =>
        currentRoute ? ({ key: 'k', name: currentRoute } as never) : undefined,
      );
    invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('replaces the screen the person is still on with the consent screen, and forgets the cached answer', async () => {
    await failWith(REFUSED, { consentResume: 'BodyScanCamera' });

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      StackActions.replace('BodyDataConsent', { resume: 'BodyScanCamera' }),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.auth.me(),
    });
  });

  it.each(['BodyMeasurements', 'AvatarMeasurements'] as const)(
    'brings the person back to %s itself, not to another screen',
    async screen => {
      currentRoute = screen;

      await failWith(REFUSED, { consentResume: screen });

      expect(dispatch).toHaveBeenCalledWith(
        StackActions.replace('BodyDataConsent', { resume: screen }),
      );
    },
  );

  it('does not send someone on the plain measurements to the avatar form, or the reverse', async () => {
    currentRoute = 'AvatarMeasurements';

    await failWith(REFUSED, { consentResume: 'BodyMeasurements' });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does nothing for a mutation that did not opt in', async () => {
    await failWith(REFUSED);

    expect(dispatch).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('does nothing for other errors, even from an opted-in mutation', async () => {
    await failWith(new ApiClientError('AVATAR_NOT_READY', 'busy', 409), {
      consentResume: 'BodyScanCamera',
    });
    await failWith(new TypeError('boom'), { consentResume: 'BodyScanCamera' });

    expect(dispatch).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('does not move a person who has already left the screen, but still forgets the answer', async () => {
    currentRoute = 'Main';

    await failWith(REFUSED, { consentResume: 'BodyScanCamera' });

    expect(dispatch).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.auth.me(),
    });
  });

  it('does not navigate when the consent screen is already showing', async () => {
    currentRoute = 'BodyDataConsent';

    await failWith(REFUSED, { consentResume: 'BodyScanCamera' });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does not navigate before the navigator exists', async () => {
    ready = false;

    await failWith(REFUSED, { consentResume: 'BodyScanCamera' });

    expect(dispatch).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalled();
  });
});
