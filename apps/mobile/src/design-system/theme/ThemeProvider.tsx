import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';
import { darkColours, lightColours, type Colours } from '../tokens/colours';

/** What the person (or the app) asks for. `system` follows the phone's light/dark setting. */
export type AppearancePreference = 'light' | 'dark' | 'system';

export interface Theme {
  readonly colours: Colours;
  readonly isDark: boolean;
}

const LIGHT: Theme = { colours: lightColours, isDark: false };
const DARK: Theme = { colours: darkColours, isDark: true };

// Without a provider (a screen rendered on its own) the app is light, as it was before themes.
const ThemeContext = createContext<Theme>(LIGHT);

interface ThemeProviderProps {
  readonly preference: AppearancePreference;
  readonly children: ReactNode;
}

/** Makes the palette in force available to everything below it. */
export function ThemeProvider({
  preference,
  children,
}: ThemeProviderProps): ReactElement {
  const systemScheme = useColorScheme();
  const isDark =
    preference === 'dark' ||
    (preference === 'system' && systemScheme === 'dark');
  const theme = useMemo(() => (isDark ? DARK : LIGHT), [isDark]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

/** The palette in force, and whether it is the dark one. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
