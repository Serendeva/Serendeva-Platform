import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (payload: Record<string, unknown>) => void;
const handlers = new Map<string, Map<string, Handler>>();

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation(() => ({
    on: vi.fn(),
    close: vi.fn(async () => undefined),
    getJob: vi.fn(async () => undefined),
  })),
  QueueEvents: vi.fn().mockImplementation((name: string) => {
    const byEvent = new Map<string, Handler>();
    handlers.set(name, byEvent);
    return {
      on: vi.fn((event: string, handler: Handler) => {
        byEvent.set(event, handler);
      }),
      close: vi.fn(async () => undefined),
    };
  }),
}));

import { QueueEventsListener } from '../queue-events.listener';

function makeListener() {
  const jobResults = {
    handle: vi.fn(async () => undefined),
    markProcessing: vi.fn(async (_id: string) => undefined),
  };
  const listener = new QueueEventsListener(
    jobResults as never,
    {
      get: () => 'redis://localhost:6379',
    } as never,
  );
  listener.onModuleInit();
  return { jobResults, listener };
}

describe('QueueEventsListener - active', () => {
  beforeEach(() => handlers.clear());

  it.each(['garment', 'body', 'avatar', 'outfit'])(
    'records the real start time when a job becomes active on %s',
    (queue) => {
      const { jobResults } = makeListener();
      const onActive = handlers.get(queue)?.get('active');
      expect(onActive, `no 'active' handler registered on ${queue}`).toBeTypeOf('function');
      onActive?.({ jobId: 'job_1', prev: 'waiting' });
      expect(jobResults.markProcessing).toHaveBeenCalledWith('job_1');
    },
  );

  it('logs instead of crashing when recording the start fails', async () => {
    const { jobResults } = makeListener();
    jobResults.markProcessing.mockRejectedValueOnce(new Error('db down'));
    const unhandled = vi.fn();
    process.once('unhandledRejection', unhandled);
    const onActive = handlers.get('avatar')?.get('active');
    expect(onActive, "no 'active' handler registered on avatar").toBeTypeOf('function');
    onActive?.({ jobId: 'job_1', prev: 'waiting' });
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
