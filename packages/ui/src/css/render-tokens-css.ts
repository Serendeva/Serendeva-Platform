/**
 * Renders the tokens as the CSS custom properties web components consume
 * (`@serendeva/ui/tokens.css`). Pure: same tokens in, same string out.
 */
import { COLOUR_NAMES, darkColours, lightColours } from '../tokens/colour';
import type { ColourTokens } from '../tokens/colour';
import { elevation } from '../tokens/elevation';
import type { ShadowSpec } from '../tokens/elevation';
import { motion } from '../tokens/motion';
import { radius } from '../tokens/radius';
import { space } from '../tokens/space';
import { TYPE_STYLE_NAMES, typography } from '../tokens/typography';
import { z } from '../tokens/z';

const PX_PER_REM = 16;
const INDENT = '  ';

type Declaration = readonly [name: string, value: string];
type Theme = 'light' | 'dark';

/** `surfaceMuted` -> `surface-muted`: every multi-word token name is kebab-case in CSS. */
function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** `surfaceMuted` -> `--color-surface-muted`. */
export function colourVariableName(name: string): string {
  return `--color-${kebab(name)}`;
}

function rem(px: number): string {
  return px === 0 ? '0' : `${px / PX_PER_REM}rem`;
}

/** CSS lengths: a bare `0` for zero, `Npx` otherwise (the form the web app already writes). */
function px(value: number): string {
  return value === 0 ? '0' : `${value}px`;
}

function shadow({ x, y, blur, spread, opacity }: ShadowSpec): string {
  return `${px(x)} ${px(y)} ${px(blur)} ${px(spread)} rgba(0, 0, 0, ${opacity})`;
}

function colourDeclarations(colours: ColourTokens): Declaration[] {
  return COLOUR_NAMES.map((name): Declaration => [colourVariableName(name), colours[name]]);
}

/** Everything that changes with the theme. */
function themeDeclarations(theme: Theme): Declaration[] {
  const colours = theme === 'light' ? lightColours : darkColours;
  return [
    ['color-scheme', theme],
    ...colourDeclarations(colours),
    ['--shadow-1', shadow(elevation[theme][1])],
    ['--shadow-2', shadow(elevation[theme][2])],
  ];
}

function typeDeclarations(): Declaration[] {
  return TYPE_STYLE_NAMES.flatMap((name): Declaration[] => {
    const style = typography[name];
    const prefix = `--type-${kebab(name)}`;
    return [
      [`${prefix}-size`, rem(style.web.size)],
      [`${prefix}-line-height`, rem(style.web.lineHeight)],
      [`${prefix}-weight`, String(style.weight)],
      [`${prefix}-tracking`, `${style.tracking}em`],
    ];
  });
}

/** Everything that is the same in both themes. */
function sharedDeclarations(): Declaration[] {
  return [
    [
      '--font-sans',
      "var(--font-inter), Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
    ],
    [
      '--font-display',
      "var(--font-playfair), 'Playfair Display', Georgia, 'Times New Roman', serif",
    ],
    ...typeDeclarations(),
    ...Object.entries(space).map(([step, px]): Declaration => [`--space-${step}`, rem(px)]),
    ...Object.entries(radius).map(([name, px]): Declaration => [
      `--radius-${name}`,
      name === 'full' ? `${px}px` : rem(px),
    ]),
    ...Object.entries(motion.duration).map(([name, ms]): Declaration => [
      `--duration-${name}`,
      `${ms}ms`,
    ]),
    ...Object.entries(motion.easing).map(([name, curve]): Declaration => [`--ease-${name}`, curve]),
    ...Object.entries(z).map(([name, layer]): Declaration => [`--z-${name}`, String(layer)]),
  ];
}

function block(selector: string, declarations: readonly Declaration[], depth = 0): string {
  const pad = INDENT.repeat(depth);
  const lines = declarations.map(([name, value]) => `${pad}${INDENT}${name}: ${value};`);
  return [`${pad}${selector} {`, ...lines, `${pad}}`].join('\n');
}

export function renderTokensCss(): string {
  const dark = themeDeclarations('dark');
  return [
    '/* Generated from packages/ui/src/tokens by scripts/build-tokens-css.ts. Do not edit by hand. */',
    block(':root', [...themeDeclarations('light'), ...sharedDeclarations()]),
    // Dark follows the OS unless the page pins data-theme="light"; data-theme="dark" forces it.
    `@media (prefers-color-scheme: dark) {\n${block(":root:not([data-theme='light'])", dark, 1)}\n}`,
    block(":root[data-theme='dark']", dark),
    '',
  ].join('\n\n');
}
