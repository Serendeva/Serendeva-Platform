import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { queryKeys } from '@serendeva/api-client';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { renderSignedInApp } from '../../helpers/app';

const EVENTS = 'GET /calendar/events';

async function openCalendar(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Calendar' }));
}

// The Calendar tab in the real App (signed in), over HTTP to a fake backend.
describe('calendar', () => {
  describe('the day being looked at', () => {
    it('starts on today and shows its events with when and where', async () => {
      await renderSignedInApp();
      await openCalendar();

      expect(await screen.findByText('Today')).toBeOnTheScreen();
      expect(screen.getByText('Team offsite')).toBeOnTheScreen();
      expect(screen.getByText('09:00 to 17:00')).toBeOnTheScreen();
      expect(screen.getByText('Colombo')).toBeOnTheScreen();
      expect(screen.getByText('Dress code: Smart casual')).toBeOnTheScreen();
      expect(screen.getByText('Work')).toBeOnTheScreen();
      // Another day's event is not here.
      expect(screen.queryByText('Dinner with Maya')).toBeNull();
    });

    it('shows the outfit planned for the event', async () => {
      await renderSignedInApp();
      await openCalendar();

      expect(
        await screen.findByLabelText('Planned outfit: Smart casual'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Planned')).toBeOnTheScreen();
    });

    it('explains a planned-outfit failure and recovers without losing the event', async () => {
      const path = '/calendar/events/evt_offsite/outfits';
      const backend = await renderSignedInApp({
        prepare: b => b.fail(`GET ${path}`, 'network'),
      });
      await openCalendar();

      expect(
        await screen.findByText('Couldn’t load planned outfits'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Team offsite')).toBeOnTheScreen();
      expect(screen.queryByText('No outfit planned yet')).toBeNull();
      await fireEvent.press(
        screen.getByRole('button', {
          name: 'Retry planned outfits for Team offsite',
        }),
      );

      expect(
        await screen.findByLabelText('Planned outfit: Smart casual'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Couldn’t load planned outfits')).toBeNull();
      expect(backend.requests('GET', path)).toHaveLength(2);
    });

    it('keeps the cached outfit visible when a refresh fails', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      await screen.findByLabelText('Planned outfit: Smart casual');
      backend.fail('GET /calendar/events/evt_offsite/outfits', 'network');

      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.calendar.plannedOutfits('evt_offsite'),
        });
      });

      expect(
        await screen.findByText(
          'Couldn’t refresh planned outfits. Showing the last update.',
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByLabelText('Planned outfit: Smart casual'),
      ).toBeOnTheScreen();
      await fireEvent.press(
        screen.getByRole('button', {
          name: 'Retry planned outfits for Team offsite',
        }),
      );
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    });

    it('moves to another day from the strip, where an unplanned event says so', async () => {
      await renderSignedInApp();
      await openCalendar();
      await screen.findByText('Team offsite');

      // Tomorrow is the second day in the strip and the only other one before the wedding.
      const [, tomorrow] = screen.getAllByRole('button', { name: /1 event/ });
      if (!tomorrow) throw new Error('There is no day with one event');
      await fireEvent.press(tomorrow);

      expect(await screen.findByText('Tomorrow')).toBeOnTheScreen();
      expect(screen.getByText('Dinner with Maya')).toBeOnTheScreen();
      expect(screen.getByText('19:30')).toBeOnTheScreen();
      expect(screen.getByText('Casual outing')).toBeOnTheScreen();
      expect(
        await screen.findByText('No outfit planned yet'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Team offsite')).toBeNull();
    });

    it('marks an all-day event that came from Google', async () => {
      await renderSignedInApp();
      await openCalendar();
      await screen.findByText('Team offsite');

      const dayButtons = screen.getAllByRole('button', { name: /^[A-Z]/ });
      const withEvents = dayButtons.filter(button =>
        /\d events?$/.test(String(button.props.accessibilityLabel)),
      );
      const wedding = withEvents[2];
      if (!wedding) throw new Error('There is no third day with an event');
      await fireEvent.press(wedding);

      expect(await screen.findByText('Nimali’s wedding')).toBeOnTheScreen();
      expect(screen.getByText('All day')).toBeOnTheScreen();
      expect(screen.getByText('Google')).toBeOnTheScreen();
      expect(screen.getByText('Wedding')).toBeOnTheScreen();
    });

    it('says the day is empty when nothing is on', async () => {
      await renderSignedInApp();
      await openCalendar();
      await screen.findByText('Team offsite');

      // The day after tomorrow has nothing on.
      const [, , afterTomorrow] = screen.getAllByRole('button', {
        name: /^[A-Z][a-z]+day \d+ [A-Z][a-z]+$/,
      });
      if (!afterTomorrow) throw new Error('There is no quiet day in the strip');
      await fireEvent.press(afterTomorrow);

      expect(
        await screen.findByText('Nothing planned for this day.'),
      ).toBeOnTheScreen();
    });
  });

  describe('loading', () => {
    it('asks for the coming weeks in the device’s time zone', async () => {
      const backend = await renderSignedInApp();
      await openCalendar();
      await screen.findByText('Team offsite');

      const [request] = backend.requests('GET', '/calendar/events');
      expect(request?.query.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(request?.query.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(request?.query.get('timezone')).toEqual(expect.any(String));
    });

    it('holds the cards’ place while the events load', async () => {
      const backend = await renderSignedInApp();
      const release = backend.hold(EVENTS);

      await openCalendar();

      expect(
        await screen.findByLabelText('Loading your calendar'),
      ).toBeOnTheScreen();
      release();
      expect(await screen.findByText('Team offsite')).toBeOnTheScreen();
    });
  });

  describe('when there is nothing to show', () => {
    it('says so when there are no events', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.events = [];
        },
      });
      await openCalendar();

      expect(await screen.findByText('Nothing coming up')).toBeOnTheScreen();
      expect(screen.queryByText('Today')).toBeNull();
    });

    it('explains a failure and recovers on retry', async () => {
      const backend = await renderSignedInApp({
        prepare: b => b.fail(EVENTS, 'network'),
      });
      await openCalendar();

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByText('Team offsite')).toBeOnTheScreen();
      expect(backend.requests('GET', '/calendar/events')).toHaveLength(2);
    });
  });
});
