import { StyleSheet, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import {
  Button,
  Card,
  ThemeProvider,
  darkColours,
  lightColours,
  makeStyles,
  useTheme,
  type AppearancePreference,
  type Colours,
} from '../../../src/design-system';

// The phone's setting, which the tests choose.
let mockPhoneScheme: 'light' | 'dark' | null = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockPhoneScheme,
}));
const phoneIs = (scheme: 'light' | 'dark' | null): void => {
  mockPhoneScheme = scheme;
};

function background(testID: string): unknown {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style)
    .backgroundColor;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({ box: { backgroundColor: colours.surface } }),
);

function Box(): React.ReactElement {
  const styles = useStyles();
  return <View testID="box" style={styles.box} />;
}

function Probe(): React.ReactElement {
  const { isDark } = useTheme();
  return <View testID={isDark ? 'dark' : 'light'} />;
}

async function renderIn(preference: AppearancePreference): Promise<void> {
  await render(
    <ThemeProvider preference={preference}>
      <Probe />
      <Box />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  phoneIs('light');
});

describe('theme', () => {
  it('is light when nothing sets a theme, as the app was before themes', async () => {
    await render(<Box />);

    expect(background('box')).toBe(lightColours.surface);
  });

  it('draws styles from the palette of the theme in force', async () => {
    await renderIn('dark');

    expect(screen.getByTestId('dark')).toBeOnTheScreen();
    expect(background('box')).toBe(darkColours.surface);
  });

  it('dresses the kit in the dark palette', async () => {
    await render(
      <ThemeProvider preference="dark">
        <Card>
          <Button title="Save" onPress={jest.fn()} />
        </Card>
      </ThemeProvider>,
    );

    const button = screen.getByRole('button', { name: 'Save' });
    expect(StyleSheet.flatten(button.props.style).backgroundColor).toBe(
      darkColours.primary,
    );
    expect(StyleSheet.flatten(screen.getByText('Save').props.style).color).toBe(
      darkColours.onPrimary,
    );
  });

  describe('following the phone', () => {
    it('is dark when the phone is dark and the app follows it', async () => {
      phoneIs('dark');

      await renderIn('system');

      expect(screen.getByTestId('dark')).toBeOnTheScreen();
    });

    it('is light when the phone is light and the app follows it', async () => {
      phoneIs('light');

      await renderIn('system');

      expect(screen.getByTestId('light')).toBeOnTheScreen();
    });

    it('ignores a dark phone when the app is told to be light', async () => {
      phoneIs('dark');

      await renderIn('light');

      expect(screen.getByTestId('light')).toBeOnTheScreen();
      expect(background('box')).toBe(lightColours.surface);
    });
  });
});

/** WCAG relative luminance of `#RRGGBB`. */
function luminance(hex: string): number {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(foreground: string, backgroundHex: string): number {
  const [lighter, darker] = [
    luminance(foreground),
    luminance(backgroundHex),
  ].sort((a, b) => b - a);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

// DESIGN_SYSTEM.md §3.1: the floors each pair must keep in both themes.
const PAIRS: readonly (readonly [
  string,
  keyof Colours,
  keyof Colours,
  number,
])[] = [
  ['text on background', 'text', 'background', 7],
  ['text on surface', 'text', 'surface', 7],
  ['secondary text on background', 'textSecondary', 'background', 4.5],
  ['secondary text on surface', 'textSecondary', 'surface', 4.5],
  ['label on a primary button', 'onPrimary', 'primary', 7],
  ['champagne text on background', 'accentText', 'background', 4.5],
  ['error text on background', 'error', 'background', 4.5],
  ['success on background', 'success', 'background', 4.5],
  ['warning on background', 'warning', 'background', 4.5],
  ['control border on background', 'borderStrong', 'background', 3],
];

describe.each([
  ['light', lightColours],
  ['dark', darkColours],
] as const)('the %s palette', (_name, palette) => {
  it.each(PAIRS)('keeps %s readable', (_label, foreground, back, floor) => {
    expect(contrast(palette[foreground], palette[back])).toBeGreaterThanOrEqual(
      floor,
    );
  });
});
