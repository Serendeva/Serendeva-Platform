import type { JobResponse } from '@serendeva/types';
import { splitJobs } from '../../../../src/features/activity/utils/splitJobs';
import { jobRow } from '../../../helpers/backend-jobs';

const job = (
  id: string,
  status: JobResponse['status'],
  queuedAt = '2026-10-25T10:00:00.000Z',
) => jobRow({ id, status, queuedAt });
const ids = (jobs: readonly JobResponse[]) => jobs.map(j => j.id);

describe('splitJobs', () => {
  it('puts active jobs in progress and finished ones earlier, newest first, each job once', () => {
    const { inProgress, earlier } = splitJobs(
      [job('old', 'QUEUED', '2026-10-25T09:00:00.000Z')],
      [
        job('new', 'PROCESSING', '2026-10-25T11:00:00.000Z'),
        job('old', 'COMPLETED'),
        job('b', 'COMPLETED'),
        job('c', 'FAILED'),
      ],
    );
    expect(ids(inProgress)).toEqual(['new', 'old']);
    expect(ids(earlier)).toEqual(['b', 'c']);
  });

  it('still shows a job the history saw working that the active list has not caught up with', () => {
    // Never "earlier": it has not finished as far as anything read knows.
    const { inProgress, earlier } = splitJobs([], [job('a', 'QUEUED')]);
    expect(ids(inProgress)).toEqual(['a']);
    expect(earlier).toEqual([]);
  });

  it('shows a job once when paging repeats it (a new job shifted the next page by one)', () => {
    const { inProgress, earlier } = splitJobs(
      [],
      [
        job('a', 'QUEUED'),
        job('b', 'COMPLETED'),
        job('b', 'COMPLETED'),
        job('a', 'QUEUED'),
      ],
    );
    expect(ids(inProgress)).toEqual(['a']);
    expect(ids(earlier)).toEqual(['b']);
  });
});
