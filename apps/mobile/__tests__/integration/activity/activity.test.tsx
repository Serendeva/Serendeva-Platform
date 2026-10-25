import type { JobResponse } from '@serendeva/types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as realtime from '../../../src/core/infrastructure/realtime/realtimeClient';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR, type FakeBackend } from '../../helpers/backend';
import { ago, endedJob, jobRow } from '../../helpers/backend-jobs';
import { fail } from '../../helpers/http';
import {
  acceptConnection,
  dropConnection,
  serverEmits,
} from '../../helpers/socket';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const reads = (backend: FakeBackend) => backend.requests('GET', '/jobs');
const historyReads = (backend: FakeBackend) =>
  reads(backend).filter(r => !r.query.has('status'));
const withJobs = (jobs: JobResponse[]) => (backend: FakeBackend) => {
  backend.state.jobs = jobs;
};
const failed = (
  type: JobResponse['type'],
  msAgo: number,
  code = 'WORKER_FAILED',
  extra: Partial<JobResponse> = {},
) =>
  endedJob({
    type,
    msAgo,
    status: 'FAILED',
    error: { code, message: 'x' },
    ...extra,
  });

async function press(name: string | RegExp): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function openActivity(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await press(/^Activity/);
  await screen.findByRole('header', { name: 'Activity' });
}

/** Signs in with `jobs` on the server (the seeded six when omitted) and opens Activity. */
async function openWith(
  jobs?: JobResponse[],
  options: Parameters<typeof renderSignedInApp>[0] = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({
    ...options,
    prepare: jobs && withJobs(jobs),
  });
  await openActivity();
  return backend;
}

/** Signs in and shows Profile, once its Activity row has read the seeded jobs. */
async function openProfile(): Promise<FakeBackend> {
  const backend = await renderSignedInApp();
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByRole('button', { name: 'Activity, 2 in progress' });
  return backend;
}

/** The worker finishes the seeded garment on the server and says so over the socket. */
async function finishGarment(backend: FakeBackend): Promise<void> {
  backend.state.jobs = backend.state.jobs.map(job =>
    job.id === 'job_garment_working'
      ? { ...job, status: 'COMPLETED', completedAt: ago(0) }
      : job,
  );
  await serverEmits('job:completed', {
    jobId: 'job_garment_working',
    type: 'garment:process',
    entityId: 'gar_processing',
    result: null,
  });
}

// What we're working on, from GET /jobs, in the real App against a fake backend.
describe('activity', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('the Profile entry', () => {
    it('says how many are in progress, sits first, and opens the screen', async () => {
      await openProfile();
      const labels = screen
        .getAllByRole('button')
        .map(b => b.props.accessibilityLabel as string | undefined);
      expect(labels.findIndex(l => l?.startsWith('Activity'))).toBeLessThan(
        labels.indexOf('Change password'),
      );

      await press('Activity, 2 in progress');

      await screen.findByRole('header', { name: 'Activity' });
      expect(screen.getByText('What we’re working on')).toBeOnTheScreen();
    });

    it('shows no count when nothing is in progress', async () => {
      await renderSignedInApp({
        prepare: withJobs([endedJob({ msAgo: HOUR })]),
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );

      await screen.findByRole('button', { name: 'Activity' });
    });
  });

  describe('the list', () => {
    it('shows what is in progress as job-status rows and what ended as quiet rows', async () => {
      await openWith();

      await screen.findByRole('header', { name: 'In progress' });
      expect(screen.getByRole('header', { name: 'Earlier' })).toBeOnTheScreen();
      // Only the two active jobs get the live job-status row.
      expect(await screen.findAllByTestId('job-status')).toHaveLength(2);
      const labels = [
        'Garment photo, Removing the background and reading the details…',
        // Queued twelve minutes ago: said plainly, not left looking busy.
        'Your avatar, Taking longer than usual. You can keep using the app.',
        /^Garment photo, didn’t work, 2 minutes ago\. We couldn’t process this photo\. Try a clearer, well-lit one\.$/,
        /^Outfit on your avatar, didn’t work, 3 hours ago\. We couldn’t try that outfit on\.$/,
        /^Today’s outfits, done, 5 hours ago\. Today’s outfits are ready\.$/,
        /^Your avatar, done, 1 day ago\. Your avatar is ready\.$/,
      ];
      for (const label of labels) {
        expect(screen.getByLabelText(label)).toBeOnTheScreen();
      }
      // The outcome is a word as well as an icon.
      expect(screen.getAllByText('Didn’t work')).toHaveLength(2);
      expect(screen.getAllByText('Done')).toHaveLength(2);
      // The two failures that are the latest of their kind can be tried again.
      expect(
        screen
          .getAllByRole('button', { name: /^Try again: / })
          .map(b => b.props.accessibilityLabel),
      ).toEqual([
        'Try again: Garment photo',
        'Try again: Outfit on your avatar',
      ]);
    });

    it('words a failure by its code, falls back for the rest, and never shows the server’s text', async () => {
      await openWith([
        failed('avatar:generate', HOUR, 'LANDMARKS_NOT_FOUND'),
        failed('avatar:render-try-on', 2 * HOUR, 'ODD_CODE_9931', {
          error: { code: 'ODD_CODE_9931', message: 'SERVER-TEXT-7731' },
        }),
        failed('body:measure', 3 * HOUR),
      ]);

      await screen.findByText(
        'We couldn’t find your whole body in the photos. Stand back so you fit in frame, in good light.',
      );
      expect(
        screen.getByText('We couldn’t try that outfit on.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByLabelText(
          /^Background task, didn’t work, 3 hours ago\. Something went wrong\.$/,
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/SERVER-TEXT-7731|ODD_CODE_9931/)).toBeNull();
      expect(
        screen.queryByLabelText(/SERVER-TEXT-7731|ODD_CODE_9931/),
      ).toBeNull();
    });

    it('says "Taking longer than usual" once a job has waited five minutes', async () => {
      await openWith([
        jobRow({ status: 'PROCESSING', queuedAt: ago(4 * MINUTE + 20_000) }),
      ]);
      await screen.findByLabelText(
        'Garment photo, Removing the background and reading the details…',
      );

      // A minute on; the next read, which polling does, picks the clock up.
      jest.spyOn(Date, 'now').mockReturnValue(Date.now() + MINUTE + 1000);
      await act(async () => {
        screen
          .getByTestId('activity-list')
          .props.refreshControl.props.onRefresh();
      });

      await screen.findByLabelText(
        'Garment photo, Taking longer than usual. You can keep using the app.',
      );
    });
  });

  describe('paging', () => {
    const many = Array.from({ length: 45 }, (_, index) =>
      endedJob({ type: 'avatar:generate', msAgo: (index + 2) * DAY }),
    );
    const reachEnd = () =>
      fireEvent(screen.getByTestId('activity-list'), 'endReached', {
        distanceFromEnd: 0,
      });
    const pageOf = (backend: FakeBackend) =>
      historyReads(backend).map(r => r.query.get('page'));

    it('loads twenty at a time, and the next twenty on reaching the end', async () => {
      const backend = await openWith(many);
      await screen.findByLabelText(/^Your avatar, done, 2 days ago/);
      expect(pageOf(backend)).toEqual(['1']);
      expect(historyReads(backend)[0]?.query.get('pageSize')).toBe('20');

      await reachEnd();

      await waitFor(() => expect(pageOf(backend)).toEqual(['1', '2']));
    });

    it('keeps the list and offers a retry when the next page does not load', async () => {
      const backend = await openWith(many);
      await screen.findByLabelText(/^Your avatar, done, 2 days ago/);

      backend.fail('GET /jobs', fail(500, 'INTERNAL_ERROR'));
      await reachEnd();
      await press('Couldn’t load more — try again');

      expect(
        screen.getByLabelText(/^Your avatar, done, 2 days ago/),
      ).toBeOnTheScreen();
      // A page that did not load is not a stale list.
      expect(screen.queryByText(/Showing what we last saw/)).toBeNull();
      await waitFor(() => expect(pageOf(backend)).toEqual(['1', '2', '2']));
    });
  });

  describe('when there is nothing, or it does not load', () => {
    it('invites you to add a garment when there is no activity', async () => {
      await openWith([]);

      await screen.findByText('Nothing here yet');
      expect(
        screen.getByText(
          'Photos you add and avatars you make show up here while we work on them.',
        ),
      ).toBeOnTheScreen();
      await press('Add garment');
      await screen.findByRole('header', { name: 'Add garment' });
    });

    it('shows a skeleton while loading', async () => {
      const backend = await openProfile();
      const release = backend.hold('GET /jobs');

      await press('Activity, 2 in progress');

      await screen.findByLabelText('Loading your activity');
      release();
      await screen.findByRole('header', { name: 'Earlier' });
      expect(screen.queryByLabelText('Loading your activity')).toBeNull();
    });

    it('explains a failed load in plain words, never with the code, and tries again', async () => {
      // Nothing is in progress, so there is nothing to show but the failure.
      const backend = await renderSignedInApp({
        prepare: withJobs([endedJob({ msAgo: HOUR })]),
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await screen.findByRole('button', { name: 'Activity' });
      backend.fail('GET /jobs', 'network');
      await press('Activity');

      await screen.findByText('Couldn’t load your activity');
      expect(
        screen.getByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();

      backend.fail('GET /jobs', fail(500, 'INTERNAL_ERROR', 'boom-9915'), 2);
      await press('Try again');
      await screen.findByText(
        'Séréndeva is having trouble right now. Please try again shortly.',
      );
      expect(screen.queryByText(/boom-9915|INTERNAL_ERROR/)).toBeNull();

      await press('Try again');
      await screen.findByRole('header', { name: 'Earlier' });
    });

    it('still shows what is in progress, with the caption, when only the history does not load', async () => {
      const backend = await openProfile();
      backend.fail('GET /jobs', 'network');

      await press('Activity, 2 in progress');

      expect(await screen.findAllByTestId('job-status')).toHaveLength(2);
      await screen.findByText('Showing what we last saw. Pull to refresh.');
      expect(screen.queryByText('Couldn’t load your activity')).toBeNull();
    });

    it('keeps what it showed and says so when a refresh fails', async () => {
      const backend = await openWith();
      await screen.findByRole('header', { name: 'Earlier' });
      expect(screen.queryByText(/Showing what we last saw/)).toBeNull();

      backend.fail('GET /jobs', 'network', 2);
      await act(async () => {
        screen
          .getByTestId('activity-list')
          .props.refreshControl.props.onRefresh();
      });

      await screen.findByText('Showing what we last saw. Pull to refresh.');
      expect(screen.getByRole('header', { name: 'Earlier' })).toBeOnTheScreen();
      expect(await screen.findAllByTestId('job-status')).toHaveLength(2);
    });
  });

  describe('staying current', () => {
    /** Opens Activity with the live connection up and its first reads done. */
    async function openLive(): Promise<FakeBackend> {
      const backend = await openWith();
      await screen.findAllByTestId('job-status');
      const before = reads(backend).length;
      await acceptConnection();
      await waitFor(() =>
        expect(reads(backend).length).toBeGreaterThan(before),
      );
      return backend;
    }

    it('moves a job to Earlier by itself when it finishes, without a refresh', async () => {
      const backend = await openLive();
      await screen.findAllByTestId('job-status');
      const before = reads(backend).length;

      await finishGarment(backend);

      await waitFor(() =>
        expect(reads(backend).length).toBeGreaterThan(before),
      );
      await waitFor(() =>
        expect(screen.getAllByTestId('job-status')).toHaveLength(1),
      );
      expect(screen.getByLabelText(/^Garment photo, done, /)).toBeOnTheScreen();
    });

    it('follows a job only the history has seen working, until it ends', async () => {
      // The active read finds nothing; by the time the history is read a job has started.
      jest.spyOn(realtime, 'pollInterval').mockReturnValue(50);
      const backend = await renderSignedInApp({ prepare: withJobs([]) });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await screen.findByRole('button', { name: 'Activity' });
      const working = jobRow({ status: 'PROCESSING' });
      backend.state.jobs = [working];
      await press('Activity');
      await screen.findAllByTestId('job-status');

      backend.state.jobs = [
        { ...working, status: 'COMPLETED', completedAt: ago(0) },
      ];

      await waitFor(() =>
        expect(screen.queryAllByTestId('job-status')).toHaveLength(0),
      );
      await screen.findByLabelText(/^Garment photo, done, /);
    });

    it('reads again after the live connection comes back', async () => {
      const backend = await openLive();
      await dropConnection();
      const before = reads(backend).length;

      await acceptConnection();

      await waitFor(() =>
        expect(reads(backend).length).toBeGreaterThan(before),
      );
    });

    it('does not drop a failure that belongs to no one thing (a null entityId)', async () => {
      const backend = await openLive();
      const before = reads(backend).length;

      await serverEmits('job:failed', {
        jobId: 'job_no_entity',
        type: 'garment:process',
        entityId: null,
        error: { code: 'WORKER_FAILED', message: 'x' },
      });

      await screen.findByText('We couldn’t process a photo');
      await waitFor(() =>
        expect(reads(backend).length).toBeGreaterThan(before),
      );
    });

    it('reads once on the way in, even when the last read is fresh, and again on coming back', async () => {
      const backend = await openWith();
      await screen.findByRole('header', { name: 'Earlier' });
      await press('Back');
      await press(/^Activity/);
      await screen.findByRole('header', { name: 'Earlier' });
      await act(async () => {});
      expect(historyReads(backend)).toHaveLength(1);

      // Open a garment from its row, then come back.
      await press(/^Garment photo, didn’t work/);
      await screen.findByRole('header', { name: 'Garment' });
      await press('Back');

      await waitFor(() => expect(historyReads(backend)).toHaveLength(2));
    });
  });

  describe('where a row leads, and trying again', () => {
    it('opens the garment from its row, and starts a new photo from "Try again"', async () => {
      await openWith();

      await press(/^Garment photo, didn’t work/);
      await screen.findByRole('header', { name: 'Garment' });
      // The garment this job was for, not any garment.
      await screen.findByText('Striped Polo');
      await press('Back');

      await press('Try again: Garment photo');
      await screen.findByRole('header', { name: 'Add garment' });
    });

    it('opens the Avatar tab on that outfit, from a failed try-on’s row and from "Try again"', async () => {
      const linen = failed('avatar:render-try-on', HOUR, 'WORKER_FAILED', {
        entityId: 'out_linen',
      });
      await openWith([linen], { avatar: READY_AVATAR });
      await press(/^Outfit on your avatar, didn’t work/);
      await screen.findByText('Linen weekend');
      expect(screen.queryByRole('header', { name: 'Activity' })).toBeNull();

      await openActivity();
      await press('Try again: Outfit on your avatar');
      await screen.findByText('Linen weekend');
      expect(screen.queryByRole('header', { name: 'Activity' })).toBeNull();
    });

    it('opens your avatar from a finished one, and starts the avatar flow over from a failed one', async () => {
      await openWith(
        [
          endedJob({ type: 'avatar:generate', msAgo: 2 * DAY }),
          failed('avatar:generate', HOUR),
        ],
        { avatar: READY_AVATAR },
      );
      await press(/^Your avatar, done/);
      await screen.findByRole('header', { name: 'Your avatar' });
      await press('Back');

      await press('Try again: Your avatar');
      await screen.findByText('For the best result');
    });

    it('reads today’s suggestions again, then opens the Outfits tab, from a failed run', async () => {
      const backend = await renderSignedInApp({
        prepare: withJobs([failed('outfit:recommend', HOUR)]),
      });
      // The Outfits tab has read today's suggestions already, and that read is still fresh.
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      await screen.findByRole('header', { name: 'Outfits' });
      const daily = () =>
        backend.requests('GET', '/outfits/suggestions/daily').length;
      await waitFor(() => expect(daily()).toBe(1));
      await openActivity();

      await press('Try again: Today’s outfits');

      await screen.findByRole('header', { name: 'Outfits' });
      await waitFor(() => expect(daily()).toBe(2));
    });

    it('offers "Try again" only for the latest failure of the last day that has a flow to restart', async () => {
      await openWith([
        failed('garment:process', 2 * HOUR),
        // More than a day ago.
        failed('avatar:generate', DAY + HOUR),
        // A later try-on went through.
        failed('avatar:render-try-on', 3 * HOUR),
        endedJob({ type: 'avatar:render-try-on', msAgo: HOUR }),
        // No screen restarts a measurement yet.
        failed('body:measure', HOUR),
      ]);
      await screen.findByLabelText(/^Background task, didn’t work/);

      const retries = screen.queryAllByRole('button', { name: /^Try again: / });
      expect(retries.map(b => b.props.accessibilityLabel)).toEqual([
        'Try again: Garment photo',
      ]);
      // A row with nothing to open is not a button either.
      expect(
        screen.getByLabelText(/^Background task, didn’t work/).props
          .accessibilityRole,
      ).not.toBe('button');
    });
  });
});
