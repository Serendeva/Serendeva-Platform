import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { navigationRef } from '../../../src/core/navigation/navigationRef';
import { renderSignedInApp } from '../../helpers/app';
import { calendarEvent, type FakeBackend } from '../../helpers/backend';
import {
  deviceZone,
  entryFor,
  savedOutfitsFrom,
} from '../../helpers/backend-schedule';
import { fail } from '../../helpers/http';

const LONG = { weekday: 'long', day: 'numeric', month: 'long' } as const;
const SHORT = { weekday: 'short', day: 'numeric', month: 'short' } as const;
const DINNER = /^Dinner look, Casual outing, 2 pieces/;
const WEEKEND = /^Weekend look, Everyday, 2 pieces/;
const SMART = 'Planned outfit: Smart casual';
const offsite = 'Team offsite';

/** The local day `offset` days from today at noon. */
function localDay(offset: number): Date {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offset,
    12,
  );
}

/** `YYYY-MM-DD` of a local day, written here rather than taken from the app. */
const dateKey = (date: Date): string => date.toLocaleDateString('en-CA');

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** The calendar tab, looking at `date` (the day strip's button reads "Monday 9 November, 1 event"). */
async function openCalendar(date?: Date, events = 1): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
  await screen.findByText(offsite);
  if (date) {
    const label = date.toLocaleDateString('en-GB', LONG);
    await press(`${label}, ${events === 1 ? '1 event' : `${events} events`}`);
  }
}

async function choose(name: RegExp): Promise<void> {
  await fireEvent.press(await screen.findByRole('radio', { name }));
}

async function see(text: string | RegExp): Promise<void> {
  expect(await screen.findByText(text)).toBeOnTheScreen();
}

async function seePlanned(name: string): Promise<void> {
  expect(
    await screen.findByLabelText(`Planned outfit: ${name}`),
  ).toBeOnTheScreen();
}

/** Keeps three outfits: the picker lists only kept ones. */
function keepOutfits(b: FakeBackend): void {
  b.state.suggestions.outfits = savedOutfitsFrom(b.state.suggestions.outfits);
}

/** The calls that changed the plan, in order. */
function writes(b: FakeBackend): string[] {
  return b
    .requests()
    .filter(r => r.path.startsWith('/schedule') && r.method !== 'GET')
    .map(r => `${r.method} ${r.path}`);
}

function outfit(b: FakeBackend, id: string) {
  const found = b.state.suggestions.outfits.find(o => o.id === id);
  if (!found) throw new Error(`The fake has no outfit ${id}`);
  return found;
}

/** The app with kept outfits, on the picker for tomorrow's dinner. */
async function openDinnerPicker(
  prepare: (b: FakeBackend) => void = keepOutfits,
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({ prepare });
  await openCalendar(localDay(1));
  await press('Plan outfit for Dinner with Maya');
  return backend;
}

/** On the picker with the dinner outfit chosen, ready to send. */
async function chooseDinner(
  prepare?: (b: FakeBackend) => void,
): Promise<FakeBackend> {
  const backend = await openDinnerPicker(prepare);
  await choose(DINNER);
  return backend;
}

type Element = ReturnType<typeof screen.getByRole>;

interface FiberLike {
  readonly memoizedProps: { readonly onPress?: unknown } | null;
  readonly return: FiberLike | null;
}

/**
 * Calls the button's press handler twice inside one act, before React can redraw the button as
 * busy: the way two quick taps can land on a phone. (Found the way fireEvent finds it.)
 */
async function pressTwiceAtOnce(button: Element): Promise<void> {
  let fiber = (button as unknown as { unstable_fiber: FiberLike | null })
    .unstable_fiber;
  while (fiber && typeof fiber.memoizedProps?.onPress !== 'function') {
    fiber = fiber.return;
  }
  const handler = fiber?.memoizedProps?.onPress as (() => void) | undefined;
  if (!handler) throw new Error('The button has no press handler');
  await act(async () => {
    handler();
    handler();
  });
}

// Planning an outfit for an event from the Calendar tab, in the real App over HTTP to a fake backend.
describe('plan an outfit for an event', () => {
  describe('what the calendar shows', () => {
    it('reads the plan in one request for the window, not one per event', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await seePlanned('Smart casual');
      const reads = backend.requests('GET', '/schedule');
      expect(reads).toHaveLength(1);
      expect(reads[0]?.query.get('from')).toBe(dateKey(localDay(-2)));
      expect(reads[0]?.query.get('to')).toBe(dateKey(localDay(36)));
      const perEvent = backend
        .requests('GET')
        .filter(r => /^\/calendar\/events\/[^/]+\/outfits$/.test(r.path));
      expect(perEvent).toHaveLength(0);
      expect(screen.queryByText(/coming soon/)).toBeNull();
    });

    it('reads far enough either side for a zone a day or two off the phone’s date', async () => {
      // Zones are up to 25 hours apart: an entry can be dated two days off the phone's date.
      const zoned = (id: string, title: string, offset: number) =>
        calendarEvent({
          id,
          title,
          startAt: localDay(offset).toISOString(),
          timezone: deviceZone(),
        });
      await renderSignedInApp({
        prepare: b => {
          b.state.events.push(
            zoned('evt_early', 'Early zone', 0),
            zoned('evt_late', 'Late zone', 34),
          );
          const smart = outfit(b, 'out_smart');
          b.state.schedule.push(
            entryFor('sch_e', smart, dateKey(localDay(-2)), 'evt_early'),
            entryFor('sch_l', smart, dateKey(localDay(36)), 'evt_late'),
          );
        },
      });
      await openCalendar();

      // Today: the offsite's plan and the one dated two days back.
      await waitFor(() =>
        expect(screen.getAllByLabelText(SMART)).toHaveLength(2),
      );
      await press(`${localDay(34).toLocaleDateString('en-GB', LONG)}, 1 event`);
      expect(screen.getAllByLabelText(SMART)).toHaveLength(1);
    });

    it('holds the outfit’s place while the plan loads', async () => {
      const backend = await renderSignedInApp();
      const release = backend.hold('GET /schedule');

      await openCalendar();
      expect(screen.queryByText('No outfit planned yet')).toBeNull();
      release();

      await seePlanned('Smart casual');
    });

    it('offers no planning when the plan could not be read, until it can', async () => {
      await renderSignedInApp({
        prepare: b => b.fail('GET /schedule', 'network'),
      });
      await openCalendar();

      await see('Couldn’t load your planned outfits');
      expect(screen.queryByText('No outfit planned yet')).toBeNull();
      expect(screen.queryByRole('button', { name: /^Plan outfit/ })).toBeNull();
      await press('Retry planned outfits');
      await seePlanned('Smart casual');
    });
  });

  describe('planning', () => {
    it('sends the chosen outfit with the event and its day, and shows it planned', async () => {
      const backend = await openDinnerPicker();

      // Kept outfits only; the one for this kind of event is marked; one day, so no choice of day.
      await see('Matches this event');
      expect(screen.getByRole('radio', { name: WEEKEND })).toBeOnTheScreen();
      expect(screen.queryByText('Which day?')).toBeNull();
      await choose(DINNER);
      expect(
        screen.getByRole('radio', { name: DINNER, selected: true }),
      ).toBeOnTheScreen();
      await press('Plan outfit');

      await seePlanned('Dinner look');
      expect(screen.getByText('Planned')).toBeOnTheScreen();
      expect(backend.requests('POST', '/schedule')[0]?.body).toEqual({
        outfitId: 'out_saved_dinner',
        date: dateKey(localDay(1)),
        calendarEventId: 'evt_dinner',
      });
    });

    it('asks to choose before sending anything', async () => {
      const backend = await openDinnerPicker();

      await press('Plan outfit');

      await see('Choose an outfit first.');
      expect(writes(backend)).toEqual([]);
    });

    it('sends one request however fast Plan outfit is pressed', async () => {
      const backend = await chooseDinner();
      const release = backend.hold('POST /schedule');

      await pressTwiceAtOnce(
        screen.getByRole('button', { name: 'Plan outfit' }),
      );
      release();

      await seePlanned('Dinner look');
      expect(writes(backend)).toEqual(['POST /schedule']);
    });

    it('treats an outfit already planned there as done', async () => {
      const backend = await openDinnerPicker();
      const dinner = outfit(backend, 'out_saved_dinner');
      // A retry after a lost answer: the first request got through.
      backend.state.schedule.push(
        entryFor('sch_lost', dinner, dateKey(localDay(1)), 'evt_dinner'),
      );
      await choose(DINNER);

      await press('Plan outfit');

      await seePlanned('Dinner look');
      expect(backend.state.schedule).toHaveLength(2);
    });

    it('says what happened to the Change, not the earlier refusal, when the Change fails', async () => {
      const backend = await chooseDinner();
      const weekend = outfit(backend, 'out_saved_weekend');
      backend.state.schedule.push(
        entryFor('sch_other', weekend, dateKey(localDay(1)), 'evt_dinner'),
      );
      await press('Plan outfit');
      await see(
        'Another outfit is already planned for this. Use Change to swap it.',
      );
      backend.fail('POST /schedule', fail(500, 'INTERNAL_ERROR'));

      await press('Change outfit');

      await see(
        'Couldn’t plan that outfit. Your previous outfit is still planned.',
      );
      expect(
        screen.queryByText(
          'Another outfit is already planned for this. Use Change to swap it.',
        ),
      ).toBeNull();
    });

    it('says another outfit is planned when a second phone got there first', async () => {
      const backend = await chooseDinner();
      const weekend = outfit(backend, 'out_saved_weekend');
      backend.state.schedule.push(
        entryFor('sch_other', weekend, dateKey(localDay(1)), 'evt_dinner'),
      );
      const before = backend.requests('GET', '/schedule').length;

      await press('Plan outfit');

      await see(
        'Another outfit is already planned for this. Use Change to swap it.',
      );
      await waitFor(() =>
        expect(backend.requests('GET', '/schedule').length).toBeGreaterThan(
          before,
        ),
      );
      // The picker now knows the event has an outfit, so the button offers to change it.
      expect(
        await screen.findByRole('button', { name: 'Change outfit' }),
      ).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
      await seePlanned('Weekend look');
      expect(
        screen.getByRole('button', {
          name: 'Change outfit for Dinner with Maya',
        }),
      ).toBeOnTheScreen();
    });

    it.each([
      ['network', /Can't reach Séréndeva/],
      [
        fail(400, 'SCHEDULE_DATE_OUTSIDE_EVENT'),
        /^That day isn’t part of this event any more/,
      ],
      [
        fail(409, 'SCHEDULE_LIMIT_EXCEEDED'),
        /^You’ve planned as many outfits as we can keep/,
      ],
      [fail(429, 'THROTTLED'), /^Too many attempts/],
    ] as const)(
      'keeps the choice and explains a refusal (%#)',
      async (failure, message) => {
        const backend = await chooseDinner();
        backend.fail('POST /schedule', failure);

        await press('Plan outfit');

        await see(message);
        expect(
          screen.getByRole('radio', { name: DINNER, selected: true }),
        ).toBeOnTheScreen();
      },
    );

    it('says the outfit is gone, and lists the rest again, when it was deleted meanwhile', async () => {
      const backend = await chooseDinner();
      backend.state.suggestions.outfits =
        backend.state.suggestions.outfits.filter(
          o => o.id !== 'out_saved_dinner',
        );

      await press('Plan outfit');

      await see('That outfit is no longer there.');
      await waitFor(() =>
        expect(screen.queryByRole('radio', { name: DINNER })).toBeNull(),
      );
      expect(screen.getByRole('radio', { name: WEEKEND })).toBeOnTheScreen();
    });

    it('says the event is gone when it was deleted meanwhile', async () => {
      const backend = await chooseDinner();
      backend.state.events = backend.state.events.filter(
        e => e.id !== 'evt_dinner',
      );

      await press('Plan outfit');

      await see('That event is no longer there.');
    });

    it('lets a Google event be planned, though it cannot be edited', async () => {
      const backend = await renderSignedInApp({ prepare: keepOutfits });
      await openCalendar(localDay(3));

      expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
      await press('Plan outfit for Nimali’s wedding');
      await choose(DINNER);
      await press('Plan outfit');

      await seePlanned('Dinner look');
      expect(backend.requests('POST', '/schedule')[0]?.body).toMatchObject({
        calendarEventId: 'evt_wedding',
      });
    });
  });

  describe('the picker before there is anything to pick', () => {
    it('points to building a look when nothing is kept, and goes there', async () => {
      await openDinnerPicker(() => undefined);

      await see('No saved outfits yet');
      await press('Build a look');

      expect(
        await screen.findByRole('tab', { name: 'Avatar', selected: true }),
      ).toBeOnTheScreen();
    });

    it('says why the event could not be read, and reads it again', async () => {
      await renderSignedInApp({
        prepare: b => {
          keepOutfits(b);
          b.fail('GET /calendar/events', 'network');
        },
      });
      // Arriving before the calendar has been opened, as a link would.
      await act(async () =>
        navigationRef.navigate('PlanOutfit', {
          calendarEventId: 'evt_dinner',
          date: dateKey(localDay(1)),
        }),
      );

      await see(/Can't reach Séréndeva/);
      expect(screen.queryByText('That event is no longer there.')).toBeNull();
      await press('Try again');
      await choose(DINNER);
    });

    it('holds the rows’ place while the outfits load', async () => {
      const backend = await renderSignedInApp({ prepare: keepOutfits });
      await openCalendar(localDay(1));
      const release = backend.hold('GET /outfits');
      await press('Plan outfit for Dinner with Maya');

      expect(
        await screen.findByLabelText('Loading your outfits'),
      ).toBeOnTheScreen();
      release();
      await choose(DINNER);
    });

    it('explains a failure to load and recovers on retry', async () => {
      const backend = await renderSignedInApp({ prepare: keepOutfits });
      await openCalendar(localDay(1));
      backend.fail('GET /outfits', 'network');
      await press('Plan outfit for Dinner with Maya');

      await see('Couldn’t load your outfits');
      await press('Try again');

      await choose(DINNER);
    });
  });

  describe('changing', () => {
    const withNote = (b: FakeBackend) => {
      keepOutfits(b);
      b.state.schedule = b.state.schedule.map(e => ({
        ...e,
        notes: 'A jacket',
      }));
    };

    it('takes the old outfit off, then plans the new one, keeping the note', async () => {
      const backend = await renderSignedInApp({ prepare: withNote });
      await openCalendar();
      await press('Change outfit for Team offsite');

      await see('Planned now');
      expect(
        screen.getByRole('radio', { name: /planned now/, selected: true }),
      ).toBeOnTheScreen();
      await choose(WEEKEND);
      await press('Change outfit');

      await seePlanned('Weekend look');
      expect(writes(backend)).toEqual([
        'DELETE /schedule/sch_1',
        'POST /schedule',
      ]);
      expect(backend.requests('POST', '/schedule')[0]?.body).toEqual({
        outfitId: 'out_saved_weekend',
        date: dateKey(localDay(0)),
        calendarEventId: 'evt_offsite',
        notes: 'A jacket',
      });
    });

    it('sends nothing, and closes, when the same outfit is chosen again', async () => {
      const backend = await renderSignedInApp({ prepare: keepOutfits });
      await openCalendar();
      await press('Change outfit for Team offsite');
      await screen.findByRole('radio', { name: /planned now/, selected: true });

      await press('Change outfit');

      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'Change outfit' }),
        ).toBeNull(),
      );
      expect(writes(backend)).toEqual([]);
    });

    it.each([
      [
        1,
        'Couldn’t plan that outfit. Your previous outfit is still planned.',
        SMART,
      ],
      [
        2,
        'Couldn’t plan that outfit, and the previous one was taken off. Try again.',
        null,
      ],
    ] as const)(
      'when planning fails after the old one went (%i failed)',
      async (times, message, back) => {
        const backend = await renderSignedInApp({ prepare: keepOutfits });
        await openCalendar();
        await press('Change outfit for Team offsite');
        await choose(WEEKEND);
        backend.fail('POST /schedule', fail(500, 'INTERNAL_ERROR'), times);

        await press('Change outfit');

        // One try to put the old outfit back; the card ends as the fake's state does.
        await see(message);
        await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
        if (back) await seePlanned('Smart casual');
        else await see('No outfit planned yet');
        expect(backend.state.schedule).toHaveLength(back ? 1 : 0);
      },
    );
  });

  describe('removing', () => {
    it('takes the outfit off at once, without asking', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const backend = await renderSignedInApp();
      await openCalendar();
      await seePlanned('Smart casual');

      await press('Remove outfit from Team offsite');

      await see('No outfit planned yet');
      expect(writes(backend)).toEqual(['DELETE /schedule/sch_1']);
      expect(alert).not.toHaveBeenCalled();
    });

    it('counts an outfit already taken off elsewhere as removed', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      await seePlanned('Smart casual');
      backend.state.schedule = [];

      await press('Remove outfit from Team offsite');

      await see('No outfit planned yet');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('keeps the outfit and says why when the connection fails', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      backend.fail('DELETE /schedule/sch_1', 'network');

      await press('Remove outfit from Team offsite');

      await see(/Can't reach Séréndeva/);
      await seePlanned('Smart casual');
    });

    it('sends one request however fast Remove is pressed', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      await seePlanned('Smart casual');
      const release = backend.hold('DELETE /schedule/sch_1');

      await pressTwiceAtOnce(
        screen.getByRole('button', { name: 'Remove outfit from Team offsite' }),
      );
      release();

      await see('No outfit planned yet');
      expect(writes(backend)).toEqual(['DELETE /schedule/sch_1']);
    });
  });

  describe('when the plan goes with something else', () => {
    async function confirmDelete(alert: jest.SpyInstance): Promise<void> {
      const buttons = alert.mock.calls.at(-1)?.[2] as {
        style?: string;
        onPress?: () => void;
      }[];
      await act(async () =>
        buttons.find(b => b.style === 'destructive')?.onPress?.(),
      );
    }

    it('drops the plan of an outfit deleted from Saved outfits', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      await renderSignedInApp({
        prepare: b => {
          b.state.suggestions.outfits = b.state.suggestions.outfits.map(o =>
            o.id === 'out_smart' ? { ...o, isSaved: true } : o,
          );
        },
      });
      await openCalendar();
      await seePlanned('Smart casual');

      await fireEvent.press(screen.getByRole('tab', { name: 'Outfits' }));
      await press('Saved outfits');
      await press('Delete');
      await confirmDelete(alert);
      await see('Nothing saved yet');
      await fireEvent.press(screen.getByRole('tab', { name: 'Calendar' }));

      await see('No outfit planned yet');
    });

    it('drops the plan of an event the person deletes', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Edit Team offsite');
      await press('Delete event');
      await confirmDelete(alert);

      await see('No events on this day.');
      expect(backend.state.schedule).toHaveLength(0);
    });
  });

  describe('an event over several days', () => {
    const conference = (planned: boolean) => (b: FakeBackend) => {
      keepOutfits(b);
      b.state.events.push(
        calendarEvent({
          id: 'evt_conf',
          title: 'Design conference',
          startAt: localDay(8).toISOString(),
          endAt: localDay(10).toISOString(),
          timezone: deviceZone(),
        }),
      );
      if (planned) {
        const smart = outfit(b, 'out_smart');
        b.state.schedule.push(
          entryFor('sch_conf', smart, dateKey(localDay(8)), 'evt_conf'),
        );
      }
    };
    const chip = (offset: number) =>
      localDay(offset).toLocaleDateString('en-GB', SHORT);

    it('shows the plan on the other days too, saying which day it is for', async () => {
      await renderSignedInApp({ prepare: conference(true) });
      await openCalendar(localDay(9));

      await seePlanned('Smart casual');
      await see(`For ${localDay(8).toLocaleDateString('en-GB', LONG)}`);
    });

    it('asks which day, starting on the day looked at, and sends the one chosen', async () => {
      const backend = await renderSignedInApp({ prepare: conference(false) });
      await openCalendar(localDay(9));

      await press('Plan outfit for Design conference');
      await see('Which day?');
      expect(
        screen.getByRole('button', { name: chip(9), selected: true }),
      ).toBeOnTheScreen();
      await press(chip(10));
      await choose(DINNER);
      await press('Plan outfit');

      await seePlanned('Dinner look');
      expect(backend.requests('POST', '/schedule')[0]?.body).toMatchObject({
        calendarEventId: 'evt_conf',
        date: dateKey(localDay(10)),
      });
    });
  });

  describe('the day in the event’s own zone', () => {
    // One instant, two zones 25 hours apart: their dates differ on any machine, so the phone's own
    // date matches at most one. Expected dates come from Intl here, not from the app's code.
    const now = new Date();
    const utc = (days: number, hour: number, minute = 0) =>
      new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + days,
          hour,
          minute,
        ),
      );
    const SAME_INSTANT = utc(14, 12);
    const LATE_UTC = utc(18, 23, 30);
    const zoneDate = (timeZone: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone }).format(SAME_INSTANT);
    const event = (id: string, title: string, at: Date, tz: string | null) =>
      calendarEvent({ id, title, startAt: at.toISOString(), timezone: tz });

    const prepare = (b: FakeBackend) => {
      keepOutfits(b);
      b.state.events.push(
        event(
          'evt_kiri',
          'Line Islands brunch',
          SAME_INSTANT,
          'Pacific/Kiritimati',
        ),
        event('evt_pago', 'Samoa brunch', SAME_INSTANT, 'Pacific/Pago_Pago'),
        event('evt_utc', 'Late call', LATE_UTC, null),
      );
    };

    it.each([
      [
        'Line Islands brunch',
        () => zoneDate('Pacific/Kiritimati'),
        SAME_INSTANT,
        2,
      ],
      ['Samoa brunch', () => zoneDate('Pacific/Pago_Pago'), SAME_INSTANT, 2],
      ['Late call', () => LATE_UTC.toISOString().slice(0, 10), LATE_UTC, 1],
    ] as const)(
      'plans %s on its own zone’s date',
      async (title, expected, at, count) => {
        expect(zoneDate('Pacific/Kiritimati')).not.toBe(
          zoneDate('Pacific/Pago_Pago'),
        );
        const backend = await renderSignedInApp({ prepare });
        await openCalendar(
          new Date(at.getFullYear(), at.getMonth(), at.getDate(), 12),
          count,
        );

        await press(`Plan outfit for ${title}`);
        await choose(DINNER);
        await press('Plan outfit');

        await seePlanned('Dinner look');
        expect(backend.requests('POST', '/schedule')[0]?.body).toMatchObject({
          date: expected(),
        });
      },
    );
  });
});
