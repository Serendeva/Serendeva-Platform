import { OUTFIT_SUGGESTIONS_COPY, type JobResponse } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { PushNotifierService } from '../push-notifier.service';
import type { PushService } from '../push.service';

const job = (overrides: Partial<JobResponse> = {}): JobResponse => ({
  id: 'job_1',
  type: 'avatar:generate',
  status: 'COMPLETED',
  progress: 100,
  entityId: 'av_1',
  entityType: 'avatar',
  result: { avatarId: 'av_1' },
  error: null,
  queuedAt: '2026-10-23T08:00:00.000Z',
  startedAt: null,
  completedAt: '2026-10-23T08:00:20.000Z',
  ...overrides,
});

function make() {
  const sendToUser = vi.fn(async () => undefined);
  const notifier = new PushNotifierService({ sendToUser } as unknown as PushService);
  return { sendToUser, notifier };
}

describe('PushNotifierService.jobEnded', () => {
  it('tells the person their avatar is ready, and what tapping it opens', async () => {
    const { notifier, sendToUser } = make();

    await notifier.jobEnded('u_1', job());

    expect(sendToUser).toHaveBeenCalledWith('u_1', {
      title: 'Your avatar is ready',
      body: 'Tap to see it in 3D.',
      data: { type: 'avatar', targetId: 'av_1' },
    });
  });

  it('tells the person a try-on is done, pointing at the outfit', async () => {
    const { notifier, sendToUser } = make();

    await notifier.jobEnded(
      'u_1',
      job({ type: 'avatar:render-try-on', entityId: 'out_1', entityType: 'outfit' }),
    );

    expect(sendToUser).toHaveBeenCalledWith(
      'u_1',
      expect.objectContaining({ data: { type: 'outfit', targetId: 'out_1' } }),
    );
  });

  it('pushes a failure in the same plain words, never the worker’s error text', async () => {
    const { notifier, sendToUser } = make();

    await notifier.jobEnded(
      'u_1',
      job({
        status: 'FAILED',
        result: null,
        error: { code: 'LANDMARKS_NOT_FOUND', message: 'No body found in the photo of Ada' },
      }),
    );

    const message = (sendToUser.mock.calls as unknown as [string, unknown][])[0]?.[1];
    expect(message).toMatchObject({ title: 'We couldn’t make your avatar' });
    expect(JSON.stringify(message)).not.toContain('Ada');
    expect(JSON.stringify(message)).not.toContain('LANDMARKS_NOT_FOUND');
  });

  it('does not push a finished garment (noise), but does push a failed one', async () => {
    const { notifier, sendToUser } = make();
    const garment = job({ type: 'garment:process', entityId: 'gar_1', entityType: 'garment' });

    await notifier.jobEnded('u_1', garment);
    expect(sendToUser).not.toHaveBeenCalled();

    await notifier.jobEnded('u_1', { ...garment, status: 'FAILED', result: null });
    expect(sendToUser).toHaveBeenCalledTimes(1);
  });

  it.each(['QUEUED', 'PROCESSING'] as const)('ignores a job that is %s', async (status) => {
    const { notifier, sendToUser } = make();

    await notifier.jobEnded('u_1', job({ status, result: null }));

    expect(sendToUser).not.toHaveBeenCalled();
  });

  it('ignores a job type nobody waits on', async () => {
    const { notifier, sendToUser } = make();

    await notifier.jobEnded('u_1', job({ type: 'size:recommend' as JobResponse['type'] }));

    expect(sendToUser).not.toHaveBeenCalled();
  });
});

describe('PushNotifierService.suggestionsReady', () => {
  it('says the day’s outfits are ready, opening the Outfits tab', async () => {
    const { notifier, sendToUser } = make();

    await notifier.suggestionsReady('u_1');

    expect(sendToUser).toHaveBeenCalledWith('u_1', {
      title: OUTFIT_SUGGESTIONS_COPY.title,
      body: OUTFIT_SUGGESTIONS_COPY.body,
      data: { type: 'outfits', targetId: null },
    });
  });
});
