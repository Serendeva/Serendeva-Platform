import type { JobResponse } from '@serendeva/types';
import type {
  TryOnAnswer,
  TryOnRemoteDataSource,
} from '../../../../src/features/try-on/data/datasources/TryOnRemoteDataSource';
import { TryOnRepositoryImpl } from '../../../../src/features/try-on/data/repositories/TryOnRepositoryImpl';

const RENDERED: TryOnAnswer = {
  avatarId: 'av_1',
  outfitId: 'out_1',
  previewUrl: 'https://r2.example.test/preview.webp',
  sceneUrl: null,
  thumbnailUrl: null,
  cached: true,
};
const QUEUED: TryOnAnswer = {
  jobId: 'job_1',
  status: 'QUEUED',
  estimatedSeconds: 30,
};

function job(overrides: Partial<JobResponse>): JobResponse {
  return {
    id: 'job_1',
    type: 'avatar:render-try-on',
    status: 'PROCESSING',
    progress: 0,
    entityId: 'out_1',
    entityType: 'outfit',
    result: null,
    error: null,
    queuedAt: '2026-10-23T08:00:00.000Z',
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

function repositoryWith(answers: {
  render: TryOnAnswer;
  job?: JobResponse;
}): TryOnRepositoryImpl {
  const remote = {
    requestRender: jest.fn().mockResolvedValue(answers.render),
    getJob: jest.fn().mockResolvedValue(answers.job),
  } as unknown as TryOnRemoteDataSource;
  return new TryOnRepositoryImpl(remote);
}

describe('TryOnRepositoryImpl', () => {
  it('tells a made render (200) from a queued one (202)', async () => {
    await expect(
      repositoryWith({ render: RENDERED }).requestRender('out_1'),
    ).resolves.toEqual({
      status: 'ready',
      result: { outfitId: 'out_1', previewUrl: RENDERED.previewUrl },
    });
    await expect(
      repositoryWith({ render: QUEUED }).requestRender('out_1'),
    ).resolves.toEqual({ status: 'rendering', jobId: 'job_1' });
  });

  it.each(['QUEUED', 'PROCESSING'] as const)(
    'is still rendering while the job is %s',
    async status => {
      const repository = repositoryWith({
        render: RENDERED,
        job: job({ status }),
      });
      await expect(repository.checkRender('out_1', 'job_1')).resolves.toEqual({
        status: 'rendering',
      });
    },
  );

  it('reads the current render, not the job’s own URLs, once the job is done', async () => {
    const repository = repositoryWith({
      render: RENDERED,
      job: job({
        status: 'COMPLETED',
        result: { previewUrl: 'https://r2.example.test/stale.webp' },
      }),
    });
    await expect(repository.checkRender('out_1', 'job_1')).resolves.toEqual({
      status: 'ready',
      result: { outfitId: 'out_1', previewUrl: RENDERED.previewUrl },
    });
  });

  it('fails with the job’s own wording, or a plain one when it has none', async () => {
    const withMessage = repositoryWith({
      render: RENDERED,
      job: job({
        status: 'FAILED',
        error: { code: 'LANDMARKS_NOT_FOUND', message: 'Try a clearer photo.' },
      }),
    });
    await expect(withMessage.checkRender('out_1', 'job_1')).resolves.toEqual({
      status: 'failed',
      message: 'Try a clearer photo.',
    });

    const withoutMessage = repositoryWith({
      render: RENDERED,
      job: job({ status: 'FAILED' }),
    });
    await expect(withoutMessage.checkRender('out_1', 'job_1')).resolves.toEqual(
      {
        status: 'failed',
        message: 'We couldn’t put that outfit on your avatar.',
      },
    );
  });

  it('does not show a render that was replaced meanwhile', async () => {
    const repository = repositoryWith({
      render: QUEUED,
      job: job({ status: 'COMPLETED' }),
    });
    await expect(repository.checkRender('out_1', 'job_1')).resolves.toEqual({
      status: 'failed',
      message:
        'Your avatar or outfit changed while it was being made. Try again.',
    });
  });
});
