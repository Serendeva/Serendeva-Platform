import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import { localFiles } from '../../helpers/files';
import { fail } from '../../helpers/http';
import {
  fakeManipulator,
  pickerCancels,
  pickerReturns,
  PREPARED_URI,
} from '../../helpers/photos';

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function openCapture(
  kind: 'body' | 'garment',
): Promise<Awaited<ReturnType<typeof renderSignedInApp>>> {
  pickerReturns(1200, 900);
  fakeManipulator(1200, 900);
  const backend = await renderSignedInApp();
  if (kind === 'body') {
    await fireEvent.press(await screen.findByRole('tab', { name: 'Avatar' }));
    await press('Create your avatar');
    const start = await screen.findByRole('button', { name: 'Start' });
    await waitFor(() => expect(start).toBeEnabled());
    await fireEvent.press(start);
    await press('Choose front photo');
    await screen.findByLabelText('Front photo');
    // The photo form needs a height before it lets the photos go (N4).
    await fireEvent.changeText(
      await screen.findByLabelText('Height (cm)'),
      '172',
    );
  } else {
    await press('Add garment');
    await press('Choose from gallery');
    await screen.findByLabelText('Selected photo');
  }
  return backend;
}

function gate(): {
  readonly promise: Promise<void>;
  readonly release: () => void;
} {
  let release: () => void = () => undefined;
  const promise = new Promise<void>(resolve => {
    release = resolve;
  });
  return { promise, release };
}

describe('local photo ownership through the real App', () => {
  it.each(['success', 'failure'] as const)(
    'keeps body photos during an upload after leaving, then clears them on %s',
    async outcome => {
      const backend = await openCapture('body');
      await press('Choose side photo');
      const side = await screen.findByLabelText('Side (optional) photo');
      const sideUri = side.props.source.uri as string;
      const release = backend.hold('POST /avatar');
      if (outcome === 'failure')
        backend.fail('POST /avatar', fail(409, 'AVATAR_NOT_READY'));
      await press('Create avatar');
      await waitFor(() =>
        expect(backend.requests('POST', '/avatar')).toHaveLength(1),
      );
      try {
        await screen.unmount();
        expect(localFiles().has(PREPARED_URI)).toBe(true);
        expect(localFiles().has(sideUri)).toBe(true);
      } finally {
        await act(async () => release());
      }
      await waitFor(() => {
        expect(localFiles().has(PREPARED_URI)).toBe(false);
        expect(localFiles().has(sideUri)).toBe(false);
      });
    },
  );

  it('clears the replaced garment photo while keeping the new one', async () => {
    await openCapture('garment');
    await press('Choose another');
    await waitFor(() =>
      expect(screen.getByLabelText('Selected photo').props.source.uri).not.toBe(
        PREPARED_URI,
      ),
    );
    expect(localFiles().has(PREPARED_URI)).toBe(false);
    expect(
      localFiles().has(
        screen.getByLabelText('Selected photo').props.source.uri,
      ),
    ).toBe(true);
  });

  it('clears a garment photo after a successful upload', async () => {
    await openCapture('garment');
    await press('Add garment');
    await screen.findByLabelText('Untitled item, Removing the background…');
    await waitFor(() => expect(localFiles().has(PREPARED_URI)).toBe(false));
  });

  it('clears an abandoned garment photo', async () => {
    await openCapture('garment');
    await press('Back');
    await screen.findByRole('header', { name: 'Wardrobe' });
    expect(localFiles().has(PREPARED_URI)).toBe(false);
  });

  it.each(['success', 'failure'] as const)(
    'keeps an in-flight garment photo after leaving, then clears it on %s',
    async outcome => {
      const backend = await openCapture('garment');
      const release = backend.hold('POST /wardrobe/garments');
      if (outcome === 'failure')
        backend.fail('POST /wardrobe/garments', fail(429, 'JOB_QUEUE_LIMIT'));
      await press('Add garment');
      await waitFor(() =>
        expect(backend.requests('POST', '/wardrobe/garments')).toHaveLength(1),
      );
      await press('Back');
      await screen.findByRole('header', { name: 'Wardrobe' });
      try {
        expect(localFiles().has(PREPARED_URI)).toBe(true);
      } finally {
        await act(async () => release());
      }
      await waitFor(() => expect(localFiles().has(PREPARED_URI)).toBe(false));
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    },
  );

  it('retains a garment photo for retry on failure, then deletes it after retry succeeds', async () => {
    const backend = await openCapture('garment');
    backend.fail('POST /wardrobe/garments', fail(429, 'JOB_QUEUE_LIMIT'));
    await press('Add garment');
    await screen.findByText(/A few photos are still being analysed/);
    expect(localFiles().has(PREPARED_URI)).toBe(true);
    expect(screen.getByLabelText('Selected photo')).toBeOnTheScreen();
    await press('Add garment');
    await screen.findByLabelText('Untitled item, Removing the background…');
    await waitFor(() => expect(localFiles().has(PREPARED_URI)).toBe(false));
  });

  it.each(['body', 'garment'] as const)(
    'clears a %s photo prepared after leaving the screen',
    async kind => {
      await openCapture(kind);
      const pending = gate();
      const lateUri = 'file:///cache/late-photo.jpg';
      const manipulator = fakeManipulator(1200, 900);
      manipulator.saveAsync.mockImplementationOnce(async () => {
        await pending.promise;
        localFiles().add(lateUri);
        return { uri: lateUri, width: 1200, height: 900 };
      });
      await press(kind === 'body' ? 'Choose front photo' : 'Choose another');
      await waitFor(() => expect(manipulator.saveAsync).toHaveBeenCalled());
      await screen.unmount();
      await act(async () => pending.release());
      await waitFor(() => expect(localFiles().has(lateUri)).toBe(false));
    },
  );

  it.each(['body', 'garment'] as const)(
    'waits for a replacement %s photo before allowing upload',
    async kind => {
      const backend = await openCapture(kind);
      const pending = gate();
      const replacement = 'file:///cache/replacement.jpg';
      const manipulator = fakeManipulator(1200, 900);
      manipulator.saveAsync.mockImplementationOnce(async () => {
        await pending.promise;
        localFiles().add(replacement);
        return { uri: replacement, width: 1200, height: 900 };
      });
      await press(kind === 'body' ? 'Choose front photo' : 'Choose another');
      await waitFor(() => expect(manipulator.saveAsync).toHaveBeenCalled());
      const action = kind === 'body' ? 'Create avatar' : 'Add garment';
      try {
        expect(screen.getByRole('button', { name: action })).toBeDisabled();
      } finally {
        await act(async () => pending.release());
      }
      await waitFor(() =>
        expect(screen.getByRole('button', { name: action })).toBeEnabled(),
      );
      await press(action);
      const path = kind === 'body' ? '/avatar' : '/wardrobe/garments';
      await waitFor(() =>
        expect(backend.requests('POST', path)).toHaveLength(1),
      );
      const body = backend.requests('POST', path)[0]?.body as {
        readonly parts: readonly [string, unknown][];
      };
      // The first part that is a photo (the body form also sends its height, as a text part).
      const photo = body.parts.find(([field]) => field !== 'heightCm');
      expect(photo?.[1]).toMatchObject({ uri: replacement });
      await waitFor(() => expect(localFiles().has(replacement)).toBe(false));
    },
  );

  it('keeps the original garment photo when a replacement is cancelled', async () => {
    await openCapture('garment');
    pickerCancels();
    await press('Choose another');
    expect(localFiles().has(PREPARED_URI)).toBe(true);
    expect(screen.getByLabelText('Selected photo').props.source.uri).toBe(
      PREPARED_URI,
    );
  });
});
