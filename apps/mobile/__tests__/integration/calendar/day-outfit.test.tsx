import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { entryFor, savedOutfitsFrom } from '../../helpers/backend-schedule';
import { fail } from '../../helpers/http';

const LONG = { weekday: 'long', day: 'numeric', month: 'long' } as const;
const DINNER = /^Dinner look, Casual outing, 2 pieces/;
const WEEKEND = /^Weekend look, Everyday, 2 pieces/;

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

/** The fake has events today, tomorrow and in three days: the day after tomorrow is free. */
const FREE_DAY = localDay(2);

async function press(name: string | RegExp): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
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

/** The calendar tab, looking at `date` (a day with no events reads "Wednesday 11 November"). */
async function openCalendarOn(date: Date): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
  await press(date.toLocaleDateString('en-GB', LONG));
}

/** Keeps three outfits: the picker lists only kept ones. */
function keepOutfits(b: FakeBackend): void {
  b.state.suggestions.outfits = savedOutfitsFrom(b.state.suggestions.outfits);
}

function outfit(b: FakeBackend, id: string) {
  const found = b.state.suggestions.outfits.find(o => o.id === id);
  if (!found) throw new Error(`The fake has no outfit ${id}`);
  return found;
}

/** The calls that changed the plan, in order. */
function writes(b: FakeBackend): string[] {
  return b
    .requests()
    .filter(r => r.path.startsWith('/schedule') && r.method !== 'GET')
    .map(r => `${r.method} ${r.path}`);
}

/** Kept outfits, and the free day already holding the dinner look. */
function withDayPlan(b: FakeBackend): void {
  keepOutfits(b);
  const dinner = outfit(b, 'out_saved_dinner');
  b.state.schedule.push(entryFor('sch_day', dinner, dateKey(FREE_DAY), null));
}

// Planning the day's own outfit, with no event, from the Calendar tab (BL-132).
describe('plan an outfit for a day', () => {
  it('plans an outfit for a day with no event', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    await openCalendarOn(FREE_DAY);

    await see('Outfit for this day');
    await press('Plan outfit for this day');
    await choose(DINNER);
    await press('Plan outfit');

    await seePlanned('Dinner look');
    const [post] = backend.requests('POST', '/schedule');
    expect(post?.body).toEqual({
      outfitId: 'out_saved_dinner',
      date: dateKey(FREE_DAY),
    });
    expect(writes(backend)).toEqual(['POST /schedule']);
  });

  it('changes the day’s outfit: the old entry goes, the new one is planned', async () => {
    const backend = await renderSignedInApp({ prepare: withDayPlan });
    await openCalendarOn(FREE_DAY);

    await seePlanned('Dinner look');
    await press('Change outfit for this day');
    await choose(WEEKEND);
    await press('Change outfit');

    await seePlanned('Weekend look');
    expect(screen.queryByLabelText('Planned outfit: Dinner look')).toBeNull();
    expect(writes(backend)).toEqual([
      'DELETE /schedule/sch_day',
      'POST /schedule',
    ]);
  });

  it('removes the day’s outfit', async () => {
    const backend = await renderSignedInApp({ prepare: withDayPlan });
    await openCalendarOn(FREE_DAY);

    await press('Remove outfit from this day');

    expect(
      await screen.findByRole('button', { name: 'Plan outfit for this day' }),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Planned outfit: Dinner look')).toBeNull();
    expect(writes(backend)).toEqual(['DELETE /schedule/sch_day']);
  });

  it('says so when another outfit took the day first, then offers to change it', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    await openCalendarOn(FREE_DAY);
    await press('Plan outfit for this day');
    await choose(WEEKEND);
    // Another phone plans the day while this one is on the picker.
    const smart = outfit(backend, 'out_smart');
    backend.state.schedule.push(
      entryFor('sch_other', smart, dateKey(FREE_DAY), null),
    );

    await press('Plan outfit');

    await see(/Another outfit is already planned for this day/);
    // The picker reads the plan again, so the next press swaps the outfits.
    await press('Change outfit');

    await seePlanned('Weekend look');
    expect(writes(backend)).toEqual([
      'POST /schedule',
      'DELETE /schedule/sch_other',
      'POST /schedule',
    ]);
  });

  it('says what happened to the Change, not the earlier refusal, when the Change fails', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    await openCalendarOn(FREE_DAY);
    await press('Plan outfit for this day');
    await choose(WEEKEND);
    const smart = outfit(backend, 'out_smart');
    backend.state.schedule.push(
      entryFor('sch_other', smart, dateKey(FREE_DAY), null),
    );
    await press('Plan outfit');
    await see(/Another outfit is already planned for this day/);
    backend.fail('POST /schedule', fail(500, 'INTERNAL_ERROR'));

    await press('Change outfit');

    await see(
      'Couldn’t plan that outfit. Your previous outfit is still planned.',
    );
    expect(
      screen.queryByText(/Another outfit is already planned for this day/),
    ).toBeNull();
  });

  it.each([
    [
      1,
      'Couldn’t plan that outfit. Your previous outfit is still planned.',
      true,
    ],
    [
      2,
      'Couldn’t plan that outfit, and the previous one was taken off. Try again.',
      false,
    ],
  ] as const)(
    'when changing the day’s outfit fails after the old one went (%i failed)',
    async (times, message, isPutBack) => {
      const backend = await renderSignedInApp({ prepare: withDayPlan });
      await openCalendarOn(FREE_DAY);
      await press('Change outfit for this day');
      await choose(WEEKEND);
      backend.fail('POST /schedule', fail(500, 'INTERNAL_ERROR'), times);

      await press('Change outfit');

      // One try to put the old outfit back, as the day's own outfit (no event).
      await see(message);
      expect(backend.requests('POST', '/schedule').at(-1)?.body).toEqual({
        outfitId: 'out_saved_dinner',
        date: dateKey(FREE_DAY),
      });
      await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
      if (isPutBack) await seePlanned('Dinner look');
      else await see('No outfit planned yet');
      const dayPlans = backend.state.schedule.filter(
        entry => entry.calendarEventId === null,
      );
      expect(dayPlans).toHaveLength(isPutBack ? 1 : 0);
    },
  );

  it('asks to choose before sending anything', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    await openCalendarOn(FREE_DAY);
    await press('Plan outfit for this day');

    await press('Plan outfit');

    await see('Choose an outfit first.');
    expect(writes(backend)).toEqual([]);
  });

  it('keeps the day’s outfit and says why when removing it fails', async () => {
    const backend = await renderSignedInApp({ prepare: withDayPlan });
    await openCalendarOn(FREE_DAY);
    backend.fail('DELETE /schedule/sch_day', 'network');

    await press('Remove outfit from this day');

    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    await seePlanned('Dinner look');
  });

  it('explains when the saved outfits cannot be read, and reads them again', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    await openCalendarOn(FREE_DAY);
    backend.fail('GET /outfits', 'network');

    await press('Plan outfit for this day');

    await see('Couldn’t load your outfits');
    await press('Try again');
    expect(
      await screen.findByRole('radio', { name: DINNER }),
    ).toBeOnTheScreen();
  });

  it('with no events, says when the planned outfits cannot be read, and reads them again', async () => {
    await renderSignedInApp({
      prepare: b => {
        b.state.events = [];
        b.fail('GET /schedule', 'network');
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));

    await see('Couldn’t load your planned outfits');
    await press('Retry planned outfits');

    expect(
      await screen.findByRole('button', { name: 'Plan outfit for this day' }),
    ).toBeOnTheScreen();
  });

  it('keeps the outfit and says why when the plan fails', async () => {
    const backend = await renderSignedInApp({ prepare: keepOutfits });
    backend.fail(
      'POST /schedule',
      fail(409, 'SCHEDULE_LIMIT_EXCEEDED', 'Too many planned outfits.'),
    );
    await openCalendarOn(FREE_DAY);
    await press('Plan outfit for this day');
    await choose(DINNER);
    await press('Plan outfit');

    await see(/You’ve planned as many outfits as we can keep/);
    expect(screen.getByRole('radio', { name: DINNER })).toBeSelected();
  });

  it('offers today’s suggestions when planning today, and plans one', async () => {
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.events = [];
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));

    await see('Nothing coming up');
    await press('Plan outfit for this day');
    await see('Today’s suggestions');
    await choose(/^Smart casual, Work/);
    await press('Plan outfit');

    await seePlanned('Smart casual');
    const [post] = backend.requests('POST', '/schedule');
    expect(post?.body).toEqual({
      outfitId: 'out_smart',
      date: dateKey(localDay(0)),
    });
  });

  it('waits while today’s suggestions are being made, then shows them', async () => {
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.events = [];
        b.state.suggestions.mode = 'generating';
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
    await press('Plan outfit for this day');

    await see('Choosing from your wardrobe. This can take a minute.');
    backend.state.suggestions.mode = 'ready';
    await press('Check again');

    expect(
      await screen.findByRole('radio', { name: /^Smart casual, Work/ }),
    ).toBeOnTheScreen();
  });

  it('says when today’s suggestions cannot be read, and reads them again', async () => {
    // The planner is the first to ask for today's suggestions.
    await renderSignedInApp({
      prepare: b => {
        b.state.events = [];
        b.fail('GET /outfits/suggestions/daily', 'network');
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
    await press('Plan outfit for this day');

    await see('Your saved outfits');
    await press('Try suggestions again');

    expect(
      await screen.findByRole('radio', { name: /^Smart casual, Work/ }),
    ).toBeOnTheScreen();
  });

  it('lists a suggestion that was also kept once, not twice', async () => {
    await renderSignedInApp({
      prepare: b => {
        keepOutfits(b);
        b.state.events = [];
      },
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
    await press('Plan outfit for this day');

    expect(
      await screen.findByRole('radio', { name: /^Linen weekend/ }),
    ).toBeOnTheScreen();
    expect(
      screen.getAllByRole('radio', { name: /^Smart casual, Work/ }),
    ).toHaveLength(1);
  });

  it('offers no suggestions for another day: they are made for today only', async () => {
    const backend = await renderSignedInApp();
    await openCalendarOn(FREE_DAY);
    const asked = backend.requests('GET', '/outfits/suggestions/daily').length;

    await press('Plan outfit for this day');

    await see('No saved outfits yet');
    expect(screen.queryByText('Today’s suggestions')).toBeNull();
    // Asking can start a run, which counts against the day's limit.
    expect(backend.requests('GET', '/outfits/suggestions/daily')).toHaveLength(
      asked,
    );
  });

  it('does not offer a day outfit on a day with events', async () => {
    await renderSignedInApp({ prepare: keepOutfits });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));

    await see('Team offsite');
    await waitFor(() =>
      expect(screen.queryByText('Outfit for this day')).toBeNull(),
    );
  });
});
