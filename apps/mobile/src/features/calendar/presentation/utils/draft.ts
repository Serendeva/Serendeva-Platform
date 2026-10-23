import type {
  CalendarEvent,
  EventDraft,
} from '../../domain/entities/CalendarEvent';

export const TITLE_MAX_LENGTH = 120;
export const LOCATION_MAX_LENGTH = 255;
export const DRESS_CODE_MAX_LENGTH = 120;

/** A new event starts at 09:00 on the day being looked at, with no end. */
const DEFAULT_START_HOUR = 9;
const HOUR_MS = 60 * 60 * 1000;

export function newDraft(day: Date): EventDraft {
  return {
    title: '',
    startsAt: new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      DEFAULT_START_HOUR,
    ),
    endsAt: null,
    isAllDay: false,
    location: null,
    occasion: null,
    dressCode: null,
  };
}

export function draftFromEvent(event: CalendarEvent): EventDraft {
  return {
    title: event.title,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    isAllDay: event.isAllDay,
    location: event.location,
    occasion: event.occasion,
    dressCode: event.dressCode,
  };
}

/** The date of `date` with the clock of `clock`. */
function combine(date: Date, clock: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    clock.getHours(),
    clock.getMinutes(),
  );
}

/** A new start date; the clock stays, and the end moves by the same distance so the length is kept. */
export function withStartDate(draft: EventDraft, date: Date): EventDraft {
  const startsAt = combine(date, draft.startsAt);
  const shift = startsAt.getTime() - draft.startsAt.getTime();
  return {
    ...draft,
    startsAt,
    endsAt:
      draft.endsAt === null ? null : new Date(draft.endsAt.getTime() + shift),
  };
}

/** A new start time on the same day; a set end keeps its length. */
export function withStartTime(draft: EventDraft, clock: Date): EventDraft {
  const startsAt = combine(draft.startsAt, clock);
  const shift = startsAt.getTime() - draft.startsAt.getTime();
  return {
    ...draft,
    startsAt,
    endsAt:
      draft.endsAt === null ? null : new Date(draft.endsAt.getTime() + shift),
  };
}

/** A new end time, on the end's own day (the start's day when there was no end). */
export function withEndTime(draft: EventDraft, clock: Date): EventDraft {
  return { ...draft, endsAt: combine(draft.endsAt ?? draft.startsAt, clock) };
}

/** Turns the end on (an hour after the start) or off. */
export function withEnd(draft: EventDraft, hasEnd: boolean): EventDraft {
  if (!hasEnd) return { ...draft, endsAt: null };
  return { ...draft, endsAt: new Date(draft.startsAt.getTime() + HOUR_MS) };
}

/** All-day events carry no clock of their own: they start at midnight and end nowhere on the form. */
export function withAllDay(draft: EventDraft, isAllDay: boolean): EventDraft {
  return {
    ...draft,
    isAllDay,
    startsAt: isAllDay
      ? new Date(
          draft.startsAt.getFullYear(),
          draft.startsAt.getMonth(),
          draft.startsAt.getDate(),
        )
      : combine(draft.startsAt, new Date(2000, 0, 1, DEFAULT_START_HOUR)),
    endsAt: null,
  };
}

export interface DraftProblems {
  readonly title?: string;
  readonly end?: string;
}

/** What is wrong with the draft, in words for the person; empty when it can be saved. */
export function draftProblems(draft: EventDraft): DraftProblems {
  const problems: { title?: string; end?: string } = {};
  if (draft.title.trim() === '') problems.title = 'Give the event a title.';
  if (
    draft.endsAt !== null &&
    draft.endsAt.getTime() < draft.startsAt.getTime()
  ) {
    problems.end = 'The end can’t be before the start.';
  }
  return problems;
}
