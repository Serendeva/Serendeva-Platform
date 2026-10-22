import {
  GENERATING_POLL_MS,
  MAX_GENERATING_WAIT_MS,
  pollDelayWhileGenerating,
} from '../../../../src/features/outfits/presentation/hooks/useOutfits';

describe('pollDelayWhileGenerating', () => {
  it('keeps looking at a steady pace while the AI is still choosing', () => {
    expect(pollDelayWhileGenerating(0)).toBeGreaterThanOrEqual(
      GENERATING_POLL_MS,
    );
    expect(pollDelayWhileGenerating(MAX_GENERATING_WAIT_MS - 1)).not.toBe(
      false,
    );
  });

  it('stops once it has waited long enough, so a missing worker is not polled forever', () => {
    expect(pollDelayWhileGenerating(MAX_GENERATING_WAIT_MS)).toBe(false);
    expect(pollDelayWhileGenerating(MAX_GENERATING_WAIT_MS * 2)).toBe(false);
  });
});
