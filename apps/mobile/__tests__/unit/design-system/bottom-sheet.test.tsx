import { createRef } from 'react';
import { AccessibilityInfo, Text, View, type ViewInstance } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { BottomSheet } from '../../../src/design-system';

// The test renderer has no native views, so no node handle: any rendered node gets one here.
jest.mock('react-native/Libraries/ReactNative/RendererProxy', () => ({
  ...jest.requireActual('react-native/Libraries/ReactNative/RendererProxy'),
  findNodeHandle: (node: unknown) => (node ? 42 : null),
}));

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

  describe('screen-reader focus', () => {
    let focus: jest.SpyInstance;
    beforeEach(() => {
      focus = jest
        .spyOn(AccessibilityInfo, 'setAccessibilityFocus')
        .mockImplementation(() => undefined);
    });
    afterEach(() => focus.mockRestore());

    it('moves to the title once the sheet has appeared', async () => {
      await renderSheet(true);
      expect(focus).not.toHaveBeenCalled();

      await act(async () =>
        screen.getByTestId('bottom-sheet-modal').props.onShow(),
      );

      expect(focus).toHaveBeenCalledTimes(1);
    });

    it('returns to the control that opened it once the sheet has closed', async () => {
      const opener = createRef<ViewInstance>();
      const ui = (visible: boolean) => (
        <>
          <View ref={opener} />
          <BottomSheet
            visible={visible}
            title="Sort by"
            onClose={jest.fn()}
            returnFocusTo={opener}
          >
            <Text>Newest added</Text>
          </BottomSheet>
        </>
      );
      const { rerender } = await render(ui(true));
      expect(focus).not.toHaveBeenCalled();

      await rerender(ui(false));

      expect(focus).toHaveBeenCalledTimes(1);
    });

    it('does nothing on a sheet that was never opened', async () => {
      await renderSheet(false);
      expect(focus).not.toHaveBeenCalled();
    });
  });
});
