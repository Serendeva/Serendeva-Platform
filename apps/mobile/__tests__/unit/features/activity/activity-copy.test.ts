import { JOB_TYPES, WORKER_ERROR_CODES } from '@serendeva/types';
import type { JobResponse } from '@serendeva/types';
import {
  TAKING_LONG_MS,
  failureSentence,
  jobLabel,
  outcomeSentence,
  workingSentence,
} from '../../../../src/features/activity/utils/activityCopy';

const NOW = Date.parse('2026-10-25T12:00:00.000Z');
const job = (overrides: Partial<JobResponse> = {}): JobResponse => ({
  id: 'job_1',
  type: 'garment:process',
  status: 'FAILED',
  progress: 0,
  entityId: null,
  entityType: null,
  result: null,
  error: { code: 'WORKER_FAILED', message: 'raw server text' },
  queuedAt: '2026-10-25T11:59:00.000Z',
  startedAt: null,
  completedAt: '2026-10-25T11:59:30.000Z',
  ...overrides,
});
const typed = (type: string, status: JobResponse['status']): JobResponse =>
  job({ type: type as JobResponse['type'], status, error: null });

describe('what a job says', () => {
  it('names the four jobs people start, and falls back for the rest', () => {
    expect(jobLabel('garment:process')).toBe('Garment photo');
    expect(jobLabel('avatar:generate')).toBe('Your avatar');
    expect(jobLabel('avatar:render-try-on')).toBe('Outfit on your avatar');
    expect(jobLabel('outfit:recommend')).toBe('Today’s outfits');
    expect(jobLabel('body:measure')).toBe('Background task');
  });

  it('has calm sentences for every job type and a plain fallback for one it does not know', () => {
    const wordsOf = (type: string) => [
      workingSentence(typed(type, 'QUEUED'), NOW),
      workingSentence(typed(type, 'PROCESSING'), NOW),
      outcomeSentence(typed(type, 'COMPLETED')),
      outcomeSentence(typed(type, 'FAILED')),
    ];
    for (const type of Object.values(JOB_TYPES)) {
      for (const sentence of wordsOf(type)) {
        expect(sentence).toMatch(/\S/);
        expect(sentence).not.toMatch(/!|[A-Z]+_[A-Z_]+/);
      }
    }
    expect(wordsOf('something:new')).toEqual([
      'In line.',
      'Working on it…',
      'Done.',
      'Something went wrong.',
    ]);
  });

  it('says so after five minutes, and reads a queue time in the future as just queued', () => {
    const queued = (ms: number) =>
      job({
        status: 'QUEUED',
        error: null,
        queuedAt: new Date(NOW - ms).toISOString(),
      });
    expect(workingSentence(queued(TAKING_LONG_MS), NOW)).toBe(
      'In line — usually under a minute.',
    );
    expect(workingSentence(queued(TAKING_LONG_MS + 1), NOW)).toBe(
      'Taking longer than usual. You can keep using the app.',
    );
    expect(workingSentence(queued(-10 * 60_000), NOW)).toBe(
      'In line — usually under a minute.',
    );
  });
});

describe('why a job failed', () => {
  const generic = outcomeSentence(job());
  const why = (code: string) =>
    failureSentence(job({ error: { code, message: 'raw server text' } }));

  it('has its own sentence for every worker and platform code, never showing the code or the server’s text', () => {
    for (const code of [
      ...WORKER_ERROR_CODES,
      'TIMED_OUT',
      'ENQUEUE_FAILED',
      'ATTEMPT_ABORTED',
    ]) {
      expect(why(code)).not.toBe(generic);
      expect(why(code)).not.toContain(code);
      expect(why(code)).not.toContain('raw server text');
    }
  });

  it('uses the job’s own failed sentence for a generic or unknown code, or none', () => {
    expect(generic).toBe(
      'We couldn’t process this photo. Try a clearer, well-lit one.',
    );
    for (const code of ['WORKER_FAILED', 'UNKNOWN', 'A_CODE_FROM_THE_FUTURE']) {
      expect(why(code)).toBe(generic);
    }
    expect(failureSentence(job({ error: null }))).toBe(generic);
  });
});
