import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  Button,
  TOAST_VISIBLE_MS,
  ToastProvider,
  useToast,
  type ToastMessage,
} from '../../../src/design-system';

/** A screen with one button per message, each showing that toast. */
function Shows({ messages }: { readonly messages: readonly ToastMessage[] }) {
  const show = useToast();
  return (
    <>
      {messages.map(message => (
        <Button
          key={message.title}
          title={`Show ${message.title}`}
          onPress={() => show(message)}
        />
      ))}
    </>
  );
}

async function renderWith(messages: readonly ToastMessage[]): Promise<void> {
  await render(
    <ToastProvider>
      <Shows messages={messages} />
    </ToastProvider>,
  );
}

const press = (label: string) =>
  fireEvent.press(screen.getByRole('button', { name: label }));

const READY: ToastMessage = { title: 'Your shirt is ready.' };
const SAVED: ToastMessage = { title: 'Outfit saved.' };
const PLANNED: ToastMessage = { title: 'Outfit planned for Friday.' };

describe('Toast', () => {
  let screenReader: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(useReducedMotion).mockReturnValue(false);
    screenReader = jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockResolvedValue(false);
  });

  afterEach(() => {
    screenReader.mockRestore();
    jest.useRealTimers();
  });

  it('shows the message in a polite live region', async () => {
    await renderWith([READY]);

    await press('Show Your shirt is ready.');

    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();
    expect(screen.getByTestId('toast').props.accessibilityLiveRegion).toBe(
      'polite',
    );
  });

  it('asks iOS to read the message after what it is saying now', async () => {
    const os = Platform.OS;
    Platform.OS = 'ios';
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    try {
      await renderWith([READY]);
      await press('Show Your shirt is ready.');

      expect(announce).toHaveBeenCalledWith('Your shirt is ready.', {
        queue: true,
      });
    } finally {
      announce.mockRestore();
      Platform.OS = os;
    }
  });

  it('leaves after 4 seconds', async () => {
    await renderWith([READY]);
    await press('Show Your shirt is ready.');

    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS - 1);
    });
    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Your shirt is ready.')).toBeNull();
  });

  it('stays until dismissed while a screen reader is on', async () => {
    screenReader.mockResolvedValue(true);
    await renderWith([READY]);
    await press('Show Your shirt is ready.');

    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS * 5);
    });
    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();

    await press('Dismiss');
    expect(screen.queryByText('Your shirt is ready.')).toBeNull();
  });

  it('stays while it is not yet known whether a screen reader is on', async () => {
    screenReader.mockReturnValue(new Promise<boolean>(() => undefined));
    await renderWith([READY]);
    await press('Show Your shirt is ready.');

    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS * 5);
    });
    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();
  });

  it('ignores a second dismiss of a toast that already went', async () => {
    await renderWith([READY, SAVED]);
    await press('Show Your shirt is ready.');
    await press('Show Outfit saved.');

    // A quick double tap: both presses land before React draws the next toast.
    const dismissFirst = screen.getByRole('button', { name: 'Dismiss' });
    await act(async () => {
      fireEvent.press(dismissFirst);
      fireEvent.press(dismissFirst);
    });

    expect(screen.getByText('Outfit saved.')).toBeOnTheScreen();
  });

  it('runs its one action and goes', async () => {
    const onPress = jest.fn();
    await renderWith([
      { title: 'Garment deleted.', action: { label: 'Undo', onPress } },
    ]);
    await press('Show Garment deleted.');

    await press('Undo');

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Garment deleted.')).toBeNull();
  });

  it('keeps one toast waiting behind the one showing, the newest replacing it', async () => {
    await renderWith([READY, SAVED, PLANNED]);
    await press('Show Your shirt is ready.');
    await press('Show Outfit saved.');
    await press('Show Outfit planned for Friday.');

    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();
    expect(screen.queryByText('Outfit saved.')).toBeNull();
    expect(screen.queryByText('Outfit planned for Friday.')).toBeNull();

    await press('Dismiss');
    expect(screen.getByText('Outfit planned for Friday.')).toBeOnTheScreen();
    expect(screen.queryByText('Outfit saved.')).toBeNull();

    await press('Dismiss');
    expect(screen.queryByText('Outfit planned for Friday.')).toBeNull();
  });

  it('gives the waiting toast its own full 4 seconds', async () => {
    await renderWith([READY, SAVED]);
    await press('Show Your shirt is ready.');
    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS / 2);
    });
    await press('Show Outfit saved.');

    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS / 2);
    });
    expect(screen.getByText('Outfit saved.')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(TOAST_VISIBLE_MS - 1);
    });
    expect(screen.getByText('Outfit saved.')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Outfit saved.')).toBeNull();
  });

  it('fades in, and appears without moving under reduced motion', async () => {
    await renderWith([READY]);
    await press('Show Your shirt is ready.');
    expect(
      StyleSheet.flatten(screen.getByTestId('toast').props.style),
    ).toHaveProperty('opacity');

    await press('Dismiss');
    jest.mocked(useReducedMotion).mockReturnValue(true);
    await press('Show Your shirt is ready.');

    const still = StyleSheet.flatten(screen.getByTestId('toast').props.style);
    expect(still).not.toHaveProperty('opacity');
    expect(still).not.toHaveProperty('transform');
  });

  it('has a 44 pt dismiss button', async () => {
    await renderWith([READY]);
    await press('Show Your shirt is ready.');

    expect(
      StyleSheet.flatten(
        screen.getByRole('button', { name: 'Dismiss' }).props.style,
      ),
    ).toMatchObject({ width: 44, height: 44 });
  });

  it('refuses to run without a provider', async () => {
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    function Orphan() {
      useToast();
      return <Text>never</Text>;
    }
    await expect(render(<Orphan />)).rejects.toThrow(
      'useToast needs a ToastProvider above it.',
    );
    error.mockRestore();
  });
});
