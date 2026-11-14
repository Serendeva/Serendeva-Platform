import { describe, expect, it } from 'vitest';

import { COLOUR_NAMES, darkColours, lightColours } from '../../tokens/colour';
import { TYPE_STYLE_NAMES } from '../../tokens/typography';
import { colourVariableName, renderTokensCss } from '../render-tokens-css';

/** Returns the declaration block that follows `selector {`, up to its closing brace. */
function blockFor(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `selector ${selector} not found`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

describe('colourVariableName', () => {
  it.each([
    ['bg', '--color-bg'],
    ['surfaceMuted', '--color-surface-muted'],
    ['onInverseMuted', '--color-on-inverse-muted'],
    ['glassBorder', '--color-glass-border'],
  ])('should turn %s into %s', (name, expected) => {
    expect(colourVariableName(name)).toBe(expected);
  });
});

describe('renderTokensCss', () => {
  const css = renderTokensCss();

  it('should declare every colour for the light theme on :root', () => {
    const root = blockFor(css, ':root');
    for (const name of COLOUR_NAMES) {
      expect(root, name).toContain(`${colourVariableName(name)}: ${lightColours[name]};`);
    }
    expect(root).toContain('color-scheme: light;');
  });

  it.each([
    ['the data-theme dark override', ":root[data-theme='dark']"],
    ['the prefers-color-scheme dark media query', ":root:not([data-theme='light'])"],
  ])('should declare every colour for the dark theme in %s', (_, selector) => {
    const block = blockFor(css, selector);
    for (const name of COLOUR_NAMES) {
      expect(block, name).toContain(`${colourVariableName(name)}: ${darkColours[name]};`);
    }
    expect(block).toContain('color-scheme: dark;');
  });

  it('should honour the OS dark setting only inside the media query', () => {
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{/,
    );
  });

  it('should emit the dark block twice, byte for byte, so the two selectors cannot drift', () => {
    const viaAttribute = blockFor(css, ":root[data-theme='dark']");
    const viaMedia = blockFor(css, ":root:not([data-theme='light'])");
    const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();
    expect(normalise(viaMedia)).toBe(normalise(viaAttribute));
  });

  it('should emit theme-independent tokens once, on :root only', () => {
    const root = blockFor(css, ':root');
    expect(root).toContain('--space-4: 1rem;');
    expect(root).toContain('--space-24: 6rem;');
    expect(root).toContain('--radius-lg: 1.25rem;');
    expect(root).toContain('--radius-full: 9999px;');
    expect(root).toContain('--duration-quick: 150ms;');
    expect(root).toContain('--ease-standard: cubic-bezier(0.2, 0, 0, 1);');
    expect(root).toContain('--z-modal: 40;');
    expect(blockFor(css, ":root[data-theme='dark']")).not.toContain('--space-4');
  });

  it('should emit the elevation shadows per theme', () => {
    expect(blockFor(css, ':root')).toContain('--shadow-1: 0 10px 40px -10px rgba(0, 0, 0, 0.08);');
    expect(blockFor(css, ":root[data-theme='dark']")).toContain(
      '--shadow-2: 0 16px 48px -12px rgba(0, 0, 0, 0.6);',
    );
  });

  it('should emit a size, line height, weight and tracking variable for every type style', () => {
    const root = blockFor(css, ':root');
    for (const name of TYPE_STYLE_NAMES) {
      for (const part of ['size', 'line-height', 'weight', 'tracking']) {
        const kebabName = colourVariableName(name).replace('--color-', '');
        expect(root, `${name} ${part}`).toMatch(new RegExp(`--type-${kebabName}-${part}: `));
      }
    }
    expect(root).toContain('--type-body-size: 1rem;');
    expect(root).toContain('--type-label-tracking: 0.1em;');
    expect(root).toContain('--type-display-size: 4rem;');
    // Multi-word style names are kebab-case, like the colour variables.
    expect(root).toContain('--type-body-small-size: 0.875rem;');
    expect(root).not.toMatch(/--type-[a-z]+[A-Z]/);
  });

  it('should reference the next/font variables for the font stacks', () => {
    const root = blockFor(css, ':root');
    expect(root).toContain('--font-sans: var(--font-inter),');
    expect(root).toContain('--font-display: var(--font-playfair),');
  });

  it('should carry no raw colour outside a token declaration', () => {
    const outsideDeclarations = css
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && /#[0-9a-f]{3,6}\b/i.test(line));
    expect(outsideDeclarations).toEqual([]);
  });

  it('should start with a header that says the file is generated', () => {
    expect(css.startsWith('/* Generated')).toBe(true);
  });

  it('should be deterministic', () => {
    expect(renderTokensCss()).toBe(css);
  });
});
