import { Dimensions } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { BodyDataConsentScreen } from '../../../../src/features/body-scan/presentation/screens/BodyDataConsentScreen';

const mockMutate = jest.fn();
jest.mock(
  '../../../../src/features/body-scan/presentation/hooks/useBodyDataConsent',
  () => ({
    // Never reports itself busy, so only the screen's own guard can stop a second request.
    useGrantBodyDataConsent: () => ({
      mutate: mockMutate,
      isPending: false,
      isError: false,
      error: null,
    }),
  }),
);

function renderScreen() {
  const navigation = { replace: jest.fn(), goBack: jest.fn() };
  const route = {
    key: 'k',
    name: 'BodyDataConsent',
    params: { resume: 'BodyScanCamera' },
  };
  return {
    navigation,
    ui: (
      <BodyDataConsentScreen
        navigation={navigation as never}
        route={route as never}
      />
    ),
  };
}

function setFontScale(fontScale: number): void {
  Dimensions.set({
    window: { width: 390, height: 844, scale: 3, fontScale },
  });
}

describe('BodyDataConsentScreen', () => {
  afterEach(async () => {
    await act(async () => setFontScale(1));
  });

  it('sends one request however many times Allow is pressed before it answers', async () => {
    const { ui } = renderScreen();
    await render(ui);
    const allow = screen.getByRole('button', { name: 'Allow and continue' });

    await fireEvent.press(allow);
    await fireEvent.press(allow);
    await fireEvent.press(allow);

    expect(mockMutate).toHaveBeenCalledTimes(1);
  });

  it('goes back without a request for "Not now"', async () => {
    const { ui, navigation } = renderScreen();
    await render(ui);

    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('keeps the buttons below the text, outside the scroll area, at normal text size', async () => {
    setFontScale(1);
    const { ui } = renderScreen();
    await render(ui);

    expect(
      within(screen.getByTestId('consent-scroll')).queryByRole('button', {
        name: 'Allow and continue',
      }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Allow and continue' }),
    ).toBeOnTheScreen();
  });

  it('moves the buttons into the scrolling content at large text sizes so they stay reachable', async () => {
    setFontScale(2);
    const { ui } = renderScreen();
    await render(ui);
    const scroll = within(screen.getByTestId('consent-scroll'));

    expect(
      scroll.getByRole('button', { name: 'Allow and continue' }),
    ).toBeOnTheScreen();
    expect(scroll.getByRole('button', { name: 'Not now' })).toBeOnTheScreen();
  });
});
