/**
 * WCAG 2.x colour maths: parsing, alpha compositing, relative luminance and contrast ratio.
 * Pure functions, no dependencies — used by the contrast checks and their tests.
 * https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 */

export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** 0 (transparent) to 1 (opaque). */
  readonly a: number;
}

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const FUNCTIONAL_PATTERN = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;

const CHANNEL_MAX = 255;

function invalidColour(value: string): Error {
  return new Error(`Unsupported or invalid colour: ${JSON.stringify(value)}`);
}

function isChannel(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= CHANNEL_MAX;
}

/** Parses `#rgb`, `#rrggbb`, `rgb(r, g, b)` and `rgba(r, g, b, a)` (comma syntax, as React Native requires). */
export function parseColour(value: string): Rgba {
  const hex = HEX_PATTERN.exec(value);
  if (hex?.[1]) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((digit) => digit + digit)
            .join('')
        : hex[1];
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      a: 1,
    };
  }

  const functional = FUNCTIONAL_PATTERN.exec(value);
  if (functional) {
    const [, red, green, blue, alpha] = functional;
    const rgba: Rgba = {
      r: Number(red),
      g: Number(green),
      b: Number(blue),
      a: alpha === undefined ? 1 : Number(alpha),
    };
    if (isChannel(rgba.r) && isChannel(rgba.g) && isChannel(rgba.b) && rgba.a >= 0 && rgba.a <= 1) {
      return rgba;
    }
  }

  throw invalidColour(value);
}

function requireOpaque(colour: Rgba, original: string): Rgba {
  if (colour.a !== 1) {
    throw new Error(`Expected an opaque colour, got ${JSON.stringify(original)}`);
  }
  return colour;
}

function toHex({ r, g, b }: Rgba): string {
  const channel = (value: number): string => Math.round(value).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase();
}

/**
 * Blends `foreground` over an opaque `background`. An opaque foreground is returned
 * unchanged (as written); a translucent one comes back as an opaque `#RRGGBB`.
 */
export function compositeOver(foreground: string, background: string): string {
  const top = parseColour(foreground);
  const bottom = requireOpaque(parseColour(background), background);
  if (top.a === 1) return foreground;

  const mix = (over: number, under: number): number => over * top.a + under * (1 - top.a);
  return toHex({ r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 });
}

function linearise(channel: number): number {
  const srgb = channel / CHANNEL_MAX;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance({ r, g, b }: Rgba): number {
  return 0.2126 * linearise(r) + 0.7152 * linearise(g) + 0.0722 * linearise(b);
}

/** WCAG contrast ratio (1 to 21) between two opaque colours, regardless of argument order. */
export function contrastRatio(first: string, second: string): number {
  const lighterFirst = relativeLuminance(requireOpaque(parseColour(first), first));
  const lighterSecond = relativeLuminance(requireOpaque(parseColour(second), second));
  const lighter = Math.max(lighterFirst, lighterSecond);
  const darker = Math.min(lighterFirst, lighterSecond);
  return (lighter + 0.05) / (darker + 0.05);
}
