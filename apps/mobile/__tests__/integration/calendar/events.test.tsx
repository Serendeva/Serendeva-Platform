import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';

async function openCalendar(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
  await screen.findByText('Team offsite');
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** The phone's picker reports a chosen value, as the native control does. */
async function pick(testID: string, value: Date): Promise<void> {
  await fireEvent(
    screen.getByTestId(testID),
    'onChange',
    { type: 'set' },
    value,
  );
}

/** Today at the given clock, in the device's time zone. */
function todayAt(hour: number, minute = 0): Date {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
  );
}

async function confirmDelete(alert: jest.SpyInstance): Promise<void> {
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  await act(async () =>
    buttons.find(b => b.style === 'destructive')?.onPress?.(),
  );
}

function bodyOfLast(
  backend: FakeBackend,
  method: string,
  path: string,
): unknown {
  return backend.requests(method, path).at(-1)?.body;
}

// Adding, changing and deleting the person's own events, over HTTP to a fake backend.
describe('calendar events', () => {
  describe('adding', () => {
    it('saves an event on the day being looked at, with the time picked', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Add event');
      await fireEvent.changeText(
        await screen.findByLabelText('Title'),
        '  Coffee  ',
      );
      await pick('event-start-time', todayAt(14, 30));
      await press('Save event');

      // Back on the calendar, with the event in today's list.
      expect(await screen.findByText('Coffee')).toBeOnTheScreen();
      expect(bodyOfLast(backend, 'POST', '/calendar/events')).toMatchObject({
        title: 'Coffee',
        startAt: todayAt(14, 30).toISOString(),
        endAt: null,
        isAllDay: false,
        location: null,
        occasion: null,
        dressCode: null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    });

    it('sends the end, the place, the dress code and what it is for', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Add event');
      await fireEvent.changeText(
        await screen.findByLabelText('Title'),
        'Wedding lunch',
      );
      await press('Add end time');
      await pick('event-end-time', todayAt(15));
      await fireEvent.changeText(
        screen.getByLabelText('Location (optional)'),
        'Galle',
      );
      await fireEvent.changeText(
        screen.getByLabelText('Dress code (optional)'),
        'Formal',
      );
      await press('Wedding');
      await press('Save event');

      await screen.findByText('Wedding lunch');
      expect(bodyOfLast(backend, 'POST', '/calendar/events')).toMatchObject({
        endAt: todayAt(15).toISOString(),
        location: 'Galle',
        dressCode: 'Formal',
        occasion: 'WEDDING',
      });
    });

    it('asks for a title before saving, and sends nothing', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Add event');
      await press('Save event');

      expect(
        await screen.findByText('Give the event a title.'),
      ).toBeOnTheScreen();
      expect(backend.requests('POST', '/calendar/events')).toHaveLength(0);
    });

    it('does not let an event end before it starts', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Add event');
      await fireEvent.changeText(await screen.findByLabelText('Title'), 'Call');
      await press('Add end time');
      await pick('event-end-time', todayAt(7));
      await press('Save event');

      expect(
        await screen.findByText('The end can’t be before the start.'),
      ).toBeOnTheScreen();
      expect(backend.requests('POST', '/calendar/events')).toHaveLength(0);
    });

    it('takes no times for an all-day event', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Add event');
      await fireEvent.changeText(
        await screen.findByLabelText('Title'),
        'Holiday',
      );
      await press('All day');
      expect(screen.queryByTestId('event-start-time')).toBeNull();
      await press('Save event');

      await screen.findByText('Holiday');
      expect(bodyOfLast(backend, 'POST', '/calendar/events')).toMatchObject({
        isAllDay: true,
        startAt: todayAt(0).toISOString(),
        endAt: null,
      });
    });

    it('explains a failure and keeps what was typed', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      backend.fail('POST /calendar/events', 'network');

      await press('Add event');
      await fireEvent.changeText(
        await screen.findByLabelText('Title'),
        'Coffee',
      );
      await press('Save event');

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Title')).toHaveProp('value', 'Coffee');
    });
  });

  describe('changing', () => {
    it('opens the event as it is, and saves what changed', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Edit Team offsite');
      const title = await screen.findByLabelText('Title');
      expect(title).toHaveProp('value', 'Team offsite');
      expect(screen.getByLabelText('Location (optional)')).toHaveProp(
        'value',
        'Colombo',
      );
      await fireEvent.changeText(title, 'Team offsite (moved)');
      await press('Save changes');

      expect(await screen.findByText('Team offsite (moved)')).toBeOnTheScreen();
      expect(
        bodyOfLast(backend, 'PATCH', '/calendar/events/evt_offsite'),
      ).toMatchObject({
        title: 'Team offsite (moved)',
        location: 'Colombo',
        occasion: 'WORK',
      });
    });

    it('offers no Edit on an event that Google owns', async () => {
      await renderSignedInApp();
      await openCalendar();

      // The wedding is a few days on; the Edit buttons on screen are today's own events.
      expect(screen.queryByRole('button', { name: /Edit Nimali/ })).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Edit Team offsite' }),
      ).toBeOnTheScreen();
    });
  });

  describe('deleting', () => {
    it('removes the event only after confirmation', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await openCalendar();

      await press('Edit Team offsite');
      await press('Delete event');
      expect(
        backend.requests('DELETE', '/calendar/events/evt_offsite'),
      ).toHaveLength(0);

      await confirmDelete(alert);

      expect(
        await screen.findByText('Nothing planned for this day.'),
      ).toBeOnTheScreen();
      expect(
        backend.requests('DELETE', '/calendar/events/evt_offsite'),
      ).toHaveLength(1);
    });
  });
});
