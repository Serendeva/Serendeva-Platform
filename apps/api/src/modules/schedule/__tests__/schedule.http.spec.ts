import { describe, expect, it } from 'vitest';
import { ScheduleController } from '../schedule.controller';

// Status codes, validation and errors are exercised end to end in test/schedule.e2e-spec.ts. The
// throttle is not (e2e swaps the throttler store), so its configuration is asserted here.
describe('ScheduleController rate limits', () => {
  it.each([
    ['create', ScheduleController.prototype.create],
    ['remove', ScheduleController.prototype.remove],
  ])('limits %s to 30 requests per minute', (_name, handler) => {
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(30);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60_000);
  });
});
