/**
 * Chart series colours (AGENTS/DESIGN_SYSTEM.md §3.1, "Charts"): black for the primary series,
 * champagne `accentText` for the second, then neutrals; at most five series, four defined today.
 * Order is the series order. Every colour keeps 3:1 against `bg` and `surface` and every pair
 * differs in lightness (see `contrast/__tests__/contrast-rules.spec.ts`), so series stay apart
 * for colour-blind readers. Charts must still label series directly and offer a table alternative.
 */
export interface ChartTokens {
  readonly series: readonly string[];
}

export const chart: Readonly<Record<'light' | 'dark', ChartTokens>> = {
  light: { series: ['#000000', '#7F6A47', '#8A8A85', '#3F3F3D'] },
  dark: { series: ['#F5F3EE', '#D6C4AA', '#A8A8A4', '#8A8A85'] },
};
