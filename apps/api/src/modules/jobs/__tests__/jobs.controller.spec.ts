import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResultEnvelope } from '@serendeva/types';
import { JobsController } from '../jobs.controller';
import type { JobResultService } from '../../../infrastructure/queue/job-result.service';

function makeEnvelope(overrides: Partial<ResultEnvelope> = {}): ResultEnvelope {
  return {
    contractVersion: '1.0.0',
    jobId: 'job_1',
    type: 'garment:process',
    status: 'COMPLETED',
    entityId: 'garment_1',
    result: {},
    error: null,
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    workerVersion: '1.0.0',
    ...overrides,
  };
}

describe('JobsController', () => {
  let handle: ReturnType<typeof vi.fn>;
  let controller: JobsController;

  beforeEach(() => {
    handle = vi.fn().mockResolvedValue(undefined);
    controller = new JobsController({ handle } as unknown as JobResultService);
  });

  it('handles the result when the path jobId matches the envelope jobId', async () => {
    const envelope = makeEnvelope({ jobId: 'job_1' });

    const response = await controller.callback('job_1', envelope);

    expect(handle).toHaveBeenCalledWith(envelope);
    expect(response).toEqual({ success: true });
  });

  it('rejects a mismatched path jobId without calling the result handler', async () => {
    const envelope = makeEnvelope({ jobId: 'job_1' });

    await expect(controller.callback('job_2', envelope)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(handle).not.toHaveBeenCalled();
  });
});
