import { StyleSheet, Text } from 'react-native';
import * as reanimated from 'react-native-reanimated';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { JobStatus, lightColours } from '../../../src/design-system';

const STATES = ['queued', 'processing', 'completed', 'failed'] as const;

const useReducedMotion = reanimated.useReducedMotion as jest.Mock<boolean, []>;

describe('JobStatus', () => {
  beforeEach(() => {
    useReducedMotion.mockReturnValue(false);
  });

  it.each(STATES)('shows the title and message for %s', async state => {
    await render(
      <JobStatus
        state={state}
        title="Navy knit tee"
        message="Something to read"
      />,
    );

    expect(screen.getByText('Navy knit tee')).toBeOnTheScreen();
    expect(screen.getByText('Something to read')).toBeOnTheScreen();
  });

  it('is announced politely as "<title>, <message>"', async () => {
    await render(
      <JobStatus
        state="processing"
        title="Navy knit tee"
        message="Removing the background…"
      />,
    );
    const row = screen.getByTestId('job-status');

    expect(row.props.accessibilityLiveRegion).toBe('polite');
    expect(row.props.accessibilityLabel).toBe(
      'Navy knit tee, Removing the background…',
    );
  });

  it.each(['queued', 'processing'] as const)(
    'draws the 2 px progress bar while %s',
    async state => {
      await render(<JobStatus state={state} title="Tee" message="Working" />);
      const track = screen.getByTestId('job-status-bar');

      expect(StyleSheet.flatten(track.props.style).height).toBe(2);
      expect(StyleSheet.flatten(track.props.style).backgroundColor).toBe(
        lightColours.surfaceMuted,
      );
    },
  );

  it.each(['completed', 'failed'] as const)(
    'has no progress bar once %s',
    async state => {
      await render(<JobStatus state={state} title="Tee" message="Done" />);

      expect(screen.queryByTestId('job-status-bar')).toBeNull();
    },
  );

  it('keeps the bar still when the person prefers reduced motion', async () => {
    useReducedMotion.mockReturnValue(true);
    await render(
      <JobStatus state="processing" title="Tee" message="Working" />,
    );

    expect(screen.getByTestId('job-status-bar')).toBeOnTheScreen();
    expect(screen.queryByTestId('job-status-bar-moving')).toBeNull();
    expect(screen.getByTestId('job-status-bar-still')).toBeOnTheScreen();
  });

  it('moves the bar otherwise', async () => {
    await render(
      <JobStatus state="processing" title="Tee" message="Working" />,
    );

    expect(screen.getByTestId('job-status-bar-moving')).toBeOnTheScreen();
    expect(screen.queryByTestId('job-status-bar-still')).toBeNull();
  });

  it('shows a thumbnail when given one', async () => {
    await render(
      <JobStatus
        state="completed"
        title="Tee"
        message="Ready"
        thumbnail={<Text>thumb</Text>}
      />,
    );

    expect(screen.getByText('thumb')).toBeOnTheScreen();
  });

  it('offers one action and calls it on press', async () => {
    const onPress = jest.fn();
    await render(
      <JobStatus
        state="completed"
        title="Tee"
        message="Ready"
        action={{ label: 'View', onPress }}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'View' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('has no button without an action', async () => {
    await render(<JobStatus state="completed" title="Tee" message="Ready" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
