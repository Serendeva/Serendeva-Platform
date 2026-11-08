import {
  draftProblems,
  newDraft,
  withAllDay,
  withEnd,
  withEndTime,
  withStartDate,
  withStartTime,
} from '../../../src/features/calendar/presentation/utils/draft';

const at = (day: number, hour: number, minute = 0): Date =>
  new Date(2026, 9, day, hour, minute);

describe('event draft', () => {
  it('starts at nine on the chosen day, with no end', () => {
    const draft = newDraft(at(25, 17, 45));

    expect(draft.startsAt).toEqual(at(25, 9));
    expect(draft.endsAt).toBeNull();
    expect(draft.isAllDay).toBe(false);
  });

  it('keeps the clock when the date changes, and the end keeps its length', () => {
    const draft = withEnd(newDraft(at(25, 0)), true);

    const moved = withStartDate(draft, at(28, 0));

    expect(moved.startsAt).toEqual(at(28, 9));
    expect(moved.endsAt).toEqual(at(28, 10));
  });

  it('moves the end with the start time so the length stays', () => {
    const draft = withEnd(newDraft(at(25, 0)), true);

    const moved = withStartTime(draft, at(1, 14, 30));

    expect(moved.startsAt).toEqual(at(25, 14, 30));
    expect(moved.endsAt).toEqual(at(25, 15, 30));
  });

  it('sets the end time on the end’s own day', () => {
    const draft = withEnd(newDraft(at(25, 0)), true);

    expect(withEndTime(draft, at(1, 18)).endsAt).toEqual(at(25, 18));
  });

  it('turns the end on an hour after the start, and off', () => {
    const draft = newDraft(at(25, 0));

    expect(withEnd(draft, true).endsAt).toEqual(at(25, 10));
    expect(withEnd(withEnd(draft, true), false).endsAt).toBeNull();
  });

  it('starts an all-day event at midnight with no end, and back to nine when turned off', () => {
    const allDay = withAllDay(withEnd(newDraft(at(25, 0)), true), true);

    expect(allDay.isAllDay).toBe(true);
    expect(allDay.startsAt).toEqual(at(25, 0));
    expect(allDay.endsAt).toBeNull();
    expect(withAllDay(allDay, false).startsAt).toEqual(at(25, 9));
  });

  describe('problems', () => {
    it('asks for a title that is not only spaces', () => {
      expect(
        draftProblems({ ...newDraft(at(25, 0)), title: '   ' }).title,
      ).toBe('Give the event a title.');
      expect(
        draftProblems({ ...newDraft(at(25, 0)), title: 'Coffee' }),
      ).toEqual({});
    });

    it('refuses an end before the start, but allows an end equal to it', () => {
      const base = { ...newDraft(at(25, 0)), title: 'Call' };

      expect(draftProblems({ ...base, endsAt: at(25, 8) }).end).toBe(
        'The end can’t be before the start.',
      );
      expect(draftProblems({ ...base, endsAt: at(25, 9) })).toEqual({});
    });
  });
});
