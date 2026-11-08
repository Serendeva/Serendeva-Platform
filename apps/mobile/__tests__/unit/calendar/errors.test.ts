import { ApiClientError } from '@serendeva/api-client';
import {
  ChangePlanError,
  describeCalendarError,
} from '../../../src/features/calendar/presentation/utils/errors';

const api = (code: string, status: number) =>
  describeCalendarError(new ApiClientError(code, 'internal text', status));

describe('describeCalendarError', () => {
  it.each([
    [409, 'SCHEDULE_SLOT_TAKEN', /^Another outfit is already planned/],
    [400, 'SCHEDULE_DATE_OUTSIDE_EVENT', /^That day isn’t part of this event/],
    [409, 'SCHEDULE_LIMIT_EXCEEDED', /^You’ve planned as many outfits/],
    [404, 'OUTFIT_NOT_FOUND', /^That outfit is no longer there\.$/],
    [404, 'CALENDAR_EVENT_NOT_FOUND', /^That event is no longer there\.$/],
    [429, 'THROTTLED', /^Too many attempts/],
  ])('words %i %s, never with the server’s text', (status, code, message) => {
    expect(api(code, status)).toMatch(message);
    expect(api(code, status)).not.toContain('internal text');
  });

  it('says whether the previous outfit is back after a failed change', () => {
    const why = new Error('x');
    expect(describeCalendarError(new ChangePlanError(why, true))).toMatch(
      /still planned\.$/,
    );
    expect(describeCalendarError(new ChangePlanError(why, false))).toMatch(
      /taken off\. Try again\.$/,
    );
  });
});
