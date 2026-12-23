import type { StyleSheet } from 'react-native';
import type { Colours } from '../tokens/colours';
import { useTheme } from './ThemeProvider';

/**
 * Styles that depend on the palette. Write the factory once at module level, as `StyleSheet.create`
 * was; call the returned hook in the component. Each palette's styles are built once and reused.
 *
 *     const useStyles = makeStyles(colours => StyleSheet.create({ box: { backgroundColor: colours.surface } }));
 */
export function makeStyles<T extends Parameters<typeof StyleSheet.create>[0]>(
  factory: (colours: Colours) => T,
): () => T {
  const built = new WeakMap<Colours, T>();
  return function useStyles(): T {
    const { colours } = useTheme();
    let styles = built.get(colours);
    if (!styles) {
      styles = factory(colours);
      built.set(colours, styles);
    }
    return styles;
  };
}
