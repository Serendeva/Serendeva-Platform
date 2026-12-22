import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { savedOutfitsFrom } from '../../helpers/backend-schedule';
import { fail } from '../../helpers/http';
import { acceptConnection, serverEmits } from '../../helpers/socket';

const LONG = { weekday: 'long', day: 'numeric', month: 'long' } as const;
const SUGGEST = 'Suggest outfits for this event';
const ROUTE = '/outfits/suggestions/event';
const JOB = '/jobs/job_evt_1';
const MAKING =
  'Choosing from your wardrobe for this event. This can take a minute.';
const BLAZER = /^Navy blazer, Casual outing, 2 pieces/;
const KNIT = /^Soft knit, Casual outing, 2 pieces/;
const DINNER = /^Dinner look, Casual outing, 2 pieces/;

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

async function choose(name: RegExp): Promise<void> {
  await fireEvent.press(await screen.findByRole('radio', { name }));
}

async function see(text: string | RegExp): Promise<void> {
  expect(await screen.findByText(text)).toBeOnTheScreen();
}

/** Keeps three outfits: the picker lists the kept ones below the suggestions. */
function keepOutfits(b: FakeBackend): void {
  b.state.suggestions.outfits = savedOutfitsFrom(b.state.suggestions.outfits);
}

/** What the app asked the event route for, in order. */
function asked(b: FakeBackend): unknown[] {
  return b.requests('POST', ROUTE).map(request => request.body);
}

/** The app on the picker for tomorrow's dinner ("Dinner with Maya", a casual outing). */
async function openDinnerPicker(
  prepare: (b: FakeBackend) => void = keepOutfits,
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({ prepare });
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
  await press(`${localDay(1).toLocaleDateString('en-GB', LONG)}, 1 event`);
  await press('Plan outfit for Dinner with Maya');
  await see('Your saved outfits');
  return backend;
}

// Suggested outfits for one calendar event (N7), on the event's "Plan outfit" screen.
describe('suggest outfits for an event', () => {
  it('asks only when the person asks, and plans the suggestion they choose', async () => {
    const backend = await openDinnerPicker();
    expect(asked(backend)).toEqual([]);

    await press(SUGGEST);
    await choose(BLAZER);
    await press('Plan outfit');

    expect(
      await screen.findByLabelText('Planned outfit: Navy blazer'),
    ).toBeOnTheScreen();
    expect(asked(backend)).toEqual([{ calendarEventId: 'evt_dinner' }]);
    expect(backend.requests('POST', '/schedule')[0]?.body).toEqual({
      outfitId: 'out_evt_blazer',
      calendarEventId: 'evt_dinner',
      date: dateKey(localDay(1)),
    });
  });

  it('says why each one was chosen, when the suggestion says', async () => {
    await openDinnerPicker();

    await press(SUGGEST);

    await see('Light layers for a mild, dry evening.');
    expect(await screen.findByRole('radio', { name: KNIT })).toBeOnTheScreen();
  });

  it('waits while they are being made, then shows them', async () => {
    const backend = await openDinnerPicker(b => {
      keepOutfits(b);
      b.state.eventSuggestions.mode = 'generating';
    });

    await press(SUGGEST);
    await see(MAKING);
    backend.state.eventSuggestions.mode = 'ready';
    await press('Check again');

    expect(
      await screen.findByRole('radio', { name: BLAZER }),
    ).toBeOnTheScreen();
    // Checking reads the run's job; only once it is finished is the kept set asked for.
    expect(backend.requests('GET', JOB)).toHaveLength(1);
    expect(asked(backend)).toEqual([
      { calendarEventId: 'evt_dinner' },
      { calendarEventId: 'evt_dinner' },
    ]);
  });

  it('only looks at the run when checking while it is still being made', async () => {
    const backend = await openDinnerPicker(b => {
      keepOutfits(b);
      b.state.eventSuggestions.mode = 'generating';
    });

    await press(SUGGEST);
    await see(MAKING);
    await press('Check again');

    await waitFor(() => expect(backend.requests('GET', JOB)).toHaveLength(1));
    await see(MAKING);
    expect(asked(backend)).toHaveLength(1);
  });

  it('says when the run fails, and asks for another only when the person tries again', async () => {
    const backend = await openDinnerPicker(b => {
      keepOutfits(b);
      b.state.eventSuggestions.mode = 'generating';
    });
    await acceptConnection();

    await press(SUGGEST);
    await see(MAKING);
    backend.state.eventSuggestions.jobStatus = 'FAILED';
    await serverEmits('job:failed', {
      jobId: 'job_evt_1',
      type: 'outfit:recommend',
      entityId: 'evt_dinner',
      error: { code: 'WORKER_ERROR', message: 'The run failed.' },
    });

    await see(
      'Couldn’t choose outfits this time. Trying again counts as one of today’s suggestions.',
    );
    // Asking again after a failed run would start another: that is the person's call.
    expect(asked(backend)).toHaveLength(1);

    backend.state.eventSuggestions.mode = 'ready';
    await press('Try again');

    expect(
      await screen.findByRole('radio', { name: BLAZER }),
    ).toBeOnTheScreen();
    expect(asked(backend)).toHaveLength(2);
  });

  it('shows the suggestions asked for earlier when coming back to the event', async () => {
    const backend = await openDinnerPicker();
    await press(SUGGEST);
    await choose(BLAZER);
    await press('Plan outfit');
    await screen.findByLabelText('Planned outfit: Navy blazer');

    await press('Change outfit for Dinner with Maya');

    expect(
      await screen.findByRole('radio', {
        name: /^Navy blazer, Casual outing, 2 pieces.*planned now/,
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: SUGGEST })).toBeNull();
    expect(asked(backend)).toHaveLength(1);
  });

  it('says so when another run is already being made, and can try again', async () => {
    const backend = await openDinnerPicker();
    backend.fail(
      `POST ${ROUTE}`,
      fail(409, 'JOB_ALREADY_ACTIVE', 'A recommendation run is already active'),
    );

    await press(SUGGEST);
    await see(
      'Outfit suggestions are already being made. Try again in a moment.',
    );
    await press('Try again');

    expect(
      await screen.findByRole('radio', { name: BLAZER }),
    ).toBeOnTheScreen();
  });

  it('says when today’s suggestions are used up, with nothing to try again', async () => {
    const backend = await openDinnerPicker();
    backend.fail(
      `POST ${ROUTE}`,
      fail(429, 'RATE_LIMIT_EXCEEDED', 'Daily suggestion limit reached'),
    );

    await press(SUGGEST);

    await see(
      'You’ve used today’s outfit suggestions. Come back tomorrow for more.',
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    // The kept outfits still work.
    expect(
      await screen.findByRole('radio', { name: DINNER }),
    ).toBeOnTheScreen();
  });

  it('says when the event is no longer there, and the screen follows', async () => {
    const backend = await openDinnerPicker();
    // Deleted on another device while this screen was open.
    backend.state.events = backend.state.events.filter(
      event => event.id !== 'evt_dinner',
    );

    await press(SUGGEST);

    await see('That event is no longer there.');
    await see('Go back to your calendar to see what is coming up.');
  });

  it('says when there is nothing to suggest, and keeps the saved outfits', async () => {
    await openDinnerPicker(b => {
      keepOutfits(b);
      b.state.eventSuggestions.mode = 'empty';
    });

    await press(SUGGEST);

    await see(
      'No suggestions for this event yet. Add a few more pieces to your wardrobe, or choose a saved outfit.',
    );
    expect(
      await screen.findByRole('radio', { name: DINNER }),
    ).toBeOnTheScreen();
  });

  it('offers suggestions with no saved outfits, and plans one', async () => {
    const backend = await renderSignedInApp();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
    await press(`${localDay(1).toLocaleDateString('en-GB', LONG)}, 1 event`);
    await press('Plan outfit for Dinner with Maya');
    await see('No saved outfits yet');

    await press(SUGGEST);
    await choose(BLAZER);
    await press('Plan outfit');

    expect(
      await screen.findByLabelText('Planned outfit: Navy blazer'),
    ).toBeOnTheScreen();
    expect(backend.requests('POST', '/schedule')).toHaveLength(1);
  });

  it('lists a suggestion that was also kept once, not twice', async () => {
    await openDinnerPicker(b => {
      keepOutfits(b);
      const [blazer] = b.state.eventSuggestions.outfits;
      if (!blazer) throw new Error('The fake has no event suggestion');
      b.state.suggestions.outfits.push({ ...blazer, isSaved: true });
    });

    await press(SUGGEST);

    expect(await screen.findByRole('radio', { name: KNIT })).toBeOnTheScreen();
    expect(screen.getAllByRole('radio', { name: BLAZER })).toHaveLength(1);
  });

  it('credits MET Norway when the event has a place for a forecast', async () => {
    await openDinnerPicker(b => {
      keepOutfits(b);
      b.state.events = b.state.events.map(event =>
        event.id === 'evt_dinner'
          ? { ...event, location: 'Colombo', latitude: 6.93, longitude: 79.85 }
          : event,
      );
    });

    await press(SUGGEST);

    await see(
      'Uses the forecast for the event’s place when there is one. Weather data from MET Norway.',
    );
  });

  it('does not credit a forecast when the event has no place', async () => {
    await openDinnerPicker();

    await press(SUGGEST);

    expect(
      await screen.findByRole('radio', { name: BLAZER }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/MET Norway/)).toBeNull();
  });
});
