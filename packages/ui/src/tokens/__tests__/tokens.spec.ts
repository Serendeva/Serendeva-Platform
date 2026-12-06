import { describe, expect, it } from 'vitest';

import { parseColour } from '../../contrast/colour-math';
import { chart } from '../chart';
import { COLOUR_NAMES, darkColours, lightColours } from '../colour';
import { motion } from '../motion';
import { radius } from '../radius';
import { space } from '../space';
import { TYPE_STYLE_NAMES, typography } from '../typography';
import { z } from '../z';

describe('colour tokens', () => {
  it.each([
    ['light', lightColours],
    ['dark', darkColours],
  ] as const)(
    'should define every colour name with a parseable value in the %s theme',
    (_, colours) => {
      expect(Object.keys(colours).sort()).toEqual([...COLOUR_NAMES].sort());
      for (const name of COLOUR_NAMES) {
        expect(() => parseColour(colours[name]), `${name}: ${colours[name]}`).not.toThrow();
      }
    },
  );

  it('should keep the values documented in DESIGN_SYSTEM.md section 3.1 for the signature tokens', () => {
    expect(lightColours).toMatchObject({
      bg: '#FAF9F5',
      surface: '#FFFFFF',
      text: '#000000',
      accent: '#D6C4AA',
      accentText: '#7F6A47',
      primary: '#000000',
    });
    expect(darkColours).toMatchObject({
      bg: '#141311',
      surface: '#1D1C1A',
      text: '#F5F3EE',
      accentText: '#D6C4AA',
      primary: '#F5F3EE',
    });
  });

  it('should invert the primary action in the dark theme and keep the champagne accent fill', () => {
    expect(darkColours.primary).toBe(darkColours.text);
    expect(darkColours.onPrimary).toBe(darkColours.bg);
    expect(darkColours.accent).toBe(lightColours.accent);
  });
});

describe('space, radius, z and motion tokens', () => {
  it('should follow the 8 px grid with a 4 px half step', () => {
    expect(Object.values(space)).toEqual([0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128]);
  });

  it('should name space steps by quarter rem so they match the CSS variables', () => {
    expect(space[4]).toBe(16);
    expect(space[24]).toBe(96);
  });

  it('should make 20 px the signature radius', () => {
    expect(radius).toEqual({ sm: 8, md: 12, lg: 20, xl: 28, full: 9999 });
  });

  it('should stack z-index layers in strictly increasing order', () => {
    const layers = [z.base, z.sticky, z.dropdown, z.overlay, z.modal, z.toast];
    expect(layers).toEqual([...layers].sort((a, b) => a - b));
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('should keep durations fast and ordered', () => {
    expect(motion.duration).toEqual({ instant: 100, quick: 150, normal: 250, slow: 400 });
  });
});

describe('typography tokens', () => {
  it('should define the nine documented type styles', () => {
    expect(Object.keys(typography)).toEqual([...TYPE_STYLE_NAMES]);
    expect(TYPE_STYLE_NAMES).toEqual([
      'display',
      'title1',
      'title2',
      'metric',
      'heading',
      'body',
      'bodySmall',
      'label',
      'badge',
    ]);
  });

  it('should never use a mobile size larger than the web size', () => {
    for (const name of TYPE_STYLE_NAMES) {
      const style = typography[name];
      expect(style.mobile.size, name).toBeLessThanOrEqual(style.web.size);
      expect(style.mobile.lineHeight, name).toBeGreaterThanOrEqual(style.mobile.size);
      expect(style.web.lineHeight, name).toBeGreaterThanOrEqual(style.web.size);
    }
  });

  it('should use the serif display family only for styles of 24 px and above', () => {
    for (const name of TYPE_STYLE_NAMES) {
      const style = typography[name];
      if (style.family === 'display') expect(style.mobile.size, name).toBeGreaterThanOrEqual(24);
    }
  });

  it('should make the label the tracked 12 px semibold signature', () => {
    expect(typography.label).toMatchObject({
      family: 'sans',
      weight: 600,
      tracking: 0.1,
      web: { size: 12, lineHeight: 16 },
    });
  });
});

describe('chart tokens', () => {
  it.each(['light', 'dark'] as const)(
    'should allow at most five series in the %s theme',
    (theme) => {
      expect(chart[theme].series.length).toBeGreaterThanOrEqual(2);
      expect(chart[theme].series.length).toBeLessThanOrEqual(5);
    },
  );

  it.each(['light', 'dark'] as const)(
    'should list parseable, distinct series colours in the %s theme',
    (theme) => {
      const { series } = chart[theme];
      series.forEach((colour) => expect(() => parseColour(colour)).not.toThrow());
      expect(new Set(series).size).toBe(series.length);
    },
  );
});
