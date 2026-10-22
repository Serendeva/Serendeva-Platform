import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { useAppFonts } from '../../../src/design-system';

const mockUseFonts = jest.mocked(useFonts);

function Probe() {
  return <Text>{useAppFonts() ? 'ready' : 'waiting'}</Text>;
}

describe('useAppFonts', () => {
  // jest.setup.ts has fonts load at once; put that back after each test overrides it.
  afterEach(() => {
    mockUseFonts.mockImplementation(() => [true, null]);
  });

  it('is ready once the fonts are loaded', async () => {
    await render(<Probe />);

    expect(screen.getByText('ready')).toBeOnTheScreen();
  });

  it('asks for the five families the typography tokens name', async () => {
    await render(<Probe />);

    expect(Object.keys(mockUseFonts.mock.calls[0][0] as object).sort()).toEqual(
      [
        'Inter_400Regular',
        'Inter_500Medium',
        'Inter_600SemiBold',
        'PlayfairDisplay_600SemiBold',
        'PlayfairDisplay_700Bold',
      ],
    );
  });

  it('keeps waiting while the fonts are still loading', async () => {
    mockUseFonts.mockImplementation(() => [false, null]);

    await render(<Probe />);

    expect(screen.getByText('waiting')).toBeOnTheScreen();
  });

  it('is ready when loading fails, so the app falls back to system fonts instead of hanging', async () => {
    mockUseFonts.mockImplementation(() => [
      false,
      new Error('no network for fonts'),
    ]);

    await render(<Probe />);

    expect(screen.getByText('ready')).toBeOnTheScreen();
  });
});
