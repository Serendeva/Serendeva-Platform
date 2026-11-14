import { describe, expect, it } from 'vitest';

import { compositeOver, contrastRatio, parseColour, relativeLuminance } from '../colour-math';

describe('parseColour', () => {
  it('should parse a six digit hex colour as opaque', () => {
    expect(parseColour('#FAF9F5')).toEqual({ r: 250, g: 249, b: 245, a: 1 });
  });

  it('should parse a three digit hex colour', () => {
    expect(parseColour('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
  });

  it('should parse rgba() with a fractional alpha', () => {
    expect(parseColour('rgba(196, 199, 199, 0.2)')).toEqual({ r: 196, g: 199, b: 199, a: 0.2 });
  });

  it('should parse rgb() as opaque', () => {
    expect(parseColour('rgb(0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });

  it.each([
    '',
    'red',
    '#12',
    '#GGGGGG',
    'rgba(300, 0, 0, 1)',
    'rgba(0, 0, 0, 2)',
    'hsl(0, 0%, 0%)',
  ])('should throw for the unsupported or invalid colour %j', (value) => {
    expect(() => parseColour(value)).toThrow(/colour/i);
  });
});

describe('relativeLuminance', () => {
  it('should be 0 for black and 1 for white', () => {
    expect(relativeLuminance(parseColour('#000000'))).toBe(0);
    expect(relativeLuminance(parseColour('#FFFFFF'))).toBeCloseTo(1, 10);
  });
});

describe('contrastRatio', () => {
  it('should be 21 between black and white, in either order', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
  });

  it('should be 1 for identical colours', () => {
    expect(contrastRatio('#7C7C78', '#7C7C78')).toBe(1);
  });

  it('should match the published WCAG value for #767676 on white (4.54:1)', () => {
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  it('should reject a translucent colour, which has no single luminance', () => {
    expect(() => contrastRatio('rgba(0, 0, 0, 0.5)', '#FFFFFF')).toThrow(/opaque/i);
  });
});

describe('compositeOver', () => {
  it('should return the foreground unchanged when it is opaque', () => {
    expect(compositeOver('#123456', '#FFFFFF')).toBe('#123456');
  });

  it('should blend a translucent foreground over an opaque background', () => {
    // 50 % black over white is mid grey (127.5 rounds to 128 = #808080).
    expect(compositeOver('rgba(0, 0, 0, 0.5)', '#FFFFFF')).toBe('#808080');
  });

  it('should reject a translucent background', () => {
    expect(() => compositeOver('#000000', 'rgba(255, 255, 255, 0.5)')).toThrow(/opaque/i);
  });
});
