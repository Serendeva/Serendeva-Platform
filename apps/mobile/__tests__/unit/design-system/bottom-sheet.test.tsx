import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { BottomSheet } from '../../../src/design-system';

function renderSheet(visible: boolean, onClose = jest.fn()) {
  return render(
    <BottomSheet visible={visible} title="Sort by" onClose={onClose}>
      <Text>Newest added</Text>
    </BottomSheet>,
  );
}

describe('BottomSheet', () => {
  it('draws nothing while closed', async () => {
    await renderSheet(false);

    expect(screen.queryByText('Sort by')).toBeNull();
    expect(screen.queryByText('Newest added')).toBeNull();
  });

  it('shows its title as a heading and its content when open', async () => {
    await renderSheet(true);

    expect(screen.getByRole('header', { name: 'Sort by' })).toBeOnTheScreen();
    expect(screen.getByText('Newest added')).toBeOnTheScreen();
  });

  it('closes from its Close control', async () => {
    const onClose = jest.fn();
    await renderSheet(true, onClose);

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the scrim is tapped, without adding a second Close button to the screen reader', async () => {
    const onClose = jest.fn();
    await renderSheet(true, onClose);

    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
    await fireEvent.press(
      screen.getByTestId('bottom-sheet-scrim', { includeHiddenElements: true }),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on the Android back button', async () => {
    const onClose = jest.fn();
    await renderSheet(true, onClose);

    await act(async () =>
      screen.getByTestId('bottom-sheet-modal').props.onRequestClose(),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps a screen reader inside the sheet', async () => {
    await renderSheet(true);

    expect(
      screen.getByTestId('bottom-sheet').props.accessibilityViewIsModal,
    ).toBe(true);
  });

  it('slides in, or just appears when the person prefers reduced motion', async () => {
    const { rerender } = await renderSheet(true);
    expect(screen.getByTestId('bottom-sheet-modal').props.animationType).toBe(
      'slide',
    );

    jest.mocked(useReducedMotion).mockReturnValue(true);
    await rerender(
      <BottomSheet visible title="Sort by" onClose={jest.fn()}>
        <Text>Newest added</Text>
      </BottomSheet>,
    );
    expect(screen.getByTestId('bottom-sheet-modal').props.animationType).toBe(
      'none',
    );
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });
});
