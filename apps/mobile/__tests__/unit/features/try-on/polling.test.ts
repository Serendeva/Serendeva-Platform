import {
  MAX_RENDER_WAIT_MS,
  pollDelayWhileRendering,
  RENDER_POLL_MS,
} from '../../../../src/features/try-on/presentation/hooks/useTryOn';

describe('pollDelayWhileRendering', () => {
  it('keeps looking at a steady pace while the render is being made', () => {
    expect(pollDelayWhileRendering(0)).toBeGreaterThanOrEqual(RENDER_POLL_MS);
    expect(pollDelayWhileRendering(MAX_RENDER_WAIT_MS - 1)).not.toBe(false);
  });

  it('stops once it has waited long enough, so a missing worker is not polled forever', () => {
    expect(pollDelayWhileRendering(MAX_RENDER_WAIT_MS)).toBe(false);
    expect(pollDelayWhileRendering(MAX_RENDER_WAIT_MS * 2)).toBe(false);
  });
});
