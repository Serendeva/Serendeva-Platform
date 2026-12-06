/**
 * The colour pairs the design system promises are readable (AGENTS/DESIGN_SYSTEM.md §3.1 and §10),
 * and the check that measures them. Add a rule whenever a token pair starts being used for
 * text or a control boundary; the check runs against both themes.
 */
import type { ColourName, ColourTokens } from '../tokens/colour';

import { compositeOver, contrastRatio } from './colour-math';

/** WCAG 2.x AA for body text. Large text may use 3:1, but no token is reserved for it. */
export const TEXT_CONTRAST_FLOOR = 4.5;
/** WCAG 2.x AA for UI component boundaries and meaningful graphics. */
export const BOUNDARY_CONTRAST_FLOOR = 3;

export interface ContrastRule {
  /** Stable identifier, `<foreground>-on-<background>`; tests and reports refer to it. */
  readonly id: string;
  readonly foreground: ColourName;
  /** May be translucent: it is blended over `bg` first (a tint sits on the page). */
  readonly background: ColourName;
  readonly floor: number;
}

export interface ContrastResult {
  readonly rule: ContrastRule;
  readonly ratio: number;
  readonly passes: boolean;
}

function rule(foreground: ColourName, background: ColourName, floor: number): ContrastRule {
  return { id: `${foreground}-on-${background}`, foreground, background, floor };
}

const text = (foreground: ColourName, background: ColourName): ContrastRule =>
  rule(foreground, background, TEXT_CONTRAST_FLOOR);
const boundary = (foreground: ColourName, background: ColourName): ContrastRule =>
  rule(foreground, background, BOUNDARY_CONTRAST_FLOOR);

export const CONTRAST_RULES: readonly ContrastRule[] = [
  // Reading text on each surface it is used on.
  text('text', 'bg'),
  text('text', 'surface'),
  text('text', 'surfaceMuted'),
  text('textSecondary', 'bg'),
  text('textSecondary', 'surface'),
  text('textSecondary', 'surfaceMuted'),
  text('textTertiary', 'bg'),
  text('textTertiary', 'surface'),
  // Champagne that has to be read.
  text('accentText', 'bg'),
  text('accentText', 'surface'),
  // Buttons and the full-bleed CTA band.
  text('onPrimary', 'primary'),
  text('onInverse', 'inverse'),
  text('onInverseMuted', 'inverse'),
  text('accent', 'inverse'),
  // Status colours as text, on the page and on their own tint.
  text('success', 'bg'),
  text('success', 'surface'),
  text('success', 'successTint'),
  text('warning', 'bg'),
  text('warning', 'surface'),
  text('warning', 'warningTint'),
  text('danger', 'bg'),
  text('danger', 'surface'),
  text('danger', 'dangerTint'),
  // Control boundaries and the primary fill, which must be findable.
  boundary('borderStrong', 'bg'),
  boundary('borderStrong', 'surface'),
  boundary('primary', 'bg'),
];

/** Measures every rule against one theme's colours. */
export function evaluateContrast(
  colours: ColourTokens,
  rules: readonly ContrastRule[] = CONTRAST_RULES,
): ContrastResult[] {
  return rules.map((candidate) => {
    const page = colours.bg;
    const background = compositeOver(colours[candidate.background], page);
    const foreground = compositeOver(colours[candidate.foreground], background);
    const ratio = contrastRatio(foreground, background);
    return { rule: candidate, ratio, passes: ratio >= candidate.floor };
  });
}

export function findContrastFailures(
  colours: ColourTokens,
  rules: readonly ContrastRule[] = CONTRAST_RULES,
): ContrastResult[] {
  return evaluateContrast(colours, rules).filter((result) => !result.passes);
}
