import { queryKeys } from '@serendeva/api-client';
import type { JobResponse } from '@serendeva/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { useRefreshHistoryWhenJobsEnd } from '../../../../src/features/activity/hooks/useJobs';
import { jobRow } from '../../../helpers/backend-jobs';

const working = (id: string): JobResponse =>
  jobRow({ id, status: 'PROCESSING' });

// The history is read again when a job that was active no longer is.
describe('refreshing the history when a job ends', () => {
  async function setup(initial: JobResponse[] | undefined) {
    const client = new QueryClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { rerender } = await renderHook(
      ({ active }: { active: JobResponse[] | undefined }) =>
        useRefreshHistoryWhenJobsEnd(active),
      {
        initialProps: { active: initial },
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    return { invalidate, rerender };
  }

  it('does it when one of the jobs is gone', async () => {
    const { invalidate, rerender } = await setup([working('a'), working('b')]);
    expect(invalidate).not.toHaveBeenCalled();

    await rerender({ active: [working('b')] });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.jobs.history(),
    });
  });

  it('does nothing before the first read, while the same jobs go on, or when one more starts', async () => {
    const { invalidate, rerender } = await setup(undefined);

    await rerender({ active: [working('a')] });
    await rerender({ active: [working('a'), working('b')] });

    expect(invalidate).not.toHaveBeenCalled();
  });
});
