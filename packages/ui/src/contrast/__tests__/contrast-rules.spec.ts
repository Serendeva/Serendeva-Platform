import { describe, expect, it } from 'vitest';

import { chart } from '../../tokens/chart';
import { darkColours, lightColours } from '../../tokens/colour';
import type { ColourTokens } from '../../tokens/colour';
import { contrastRatio } from '../colour-math';
import {
  BOUNDARY_CONTRAST_FLOOR,
  CONTRAST_RULES,
  TEXT_CONTRAST_FLOOR,
  evaluateContrast,
  findContrastFailures,
} from '../contrast-rules';

describe('CONTRAST_RULES', () => {
  it('should cover the pairs DESIGN_SYSTEM.md section 10 requires', () => {
    const pairs = CONTRAST_RULES.map((rule) => `${rule.foreground}/${rule.background}`);
    expect(pairs).toEqual(
      expect.arrayContaining([
        'text/bg',
        'accentText/bg',
        'onInverseMuted/inverse',
        'borderStrong/surface',
      ]),
    );
  });

  it('should use only the two WCAG floors: 4.5 for text and 3 for boundaries', () => {
    const floors = new Set(CONTRAST_RULES.map((rule) => rule.floor));
    expect([...floors].sort()).toEqual([BOUNDARY_CONTRAST_FLOOR, TEXT_CONTRAST_FLOOR]);
  });

  it('should give every rule a unique identifier', () => {
    const ids = CONTRAST_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('findContrastFailures on the shipped tokens', () => {
  it('should find no failing pair in the light theme', () => {
    expect(findContrastFailures(lightColours)).toEqual([]);
  });

  it('should find no failing pair in the dark theme', () => {
    expect(findContrastFailures(darkColours)).toEqual([]);
  });

  it('should agree with the ratios quoted in DESIGN_SYSTEM.md', () => {
    expect(contrastRatio(lightColours.text, lightColours.bg)).toBeGreaterThan(18);
    expect(contrastRatio(lightColours.textSecondary, lightColours.bg)).toBeCloseTo(6.2, 0);
    expect(contrastRatio(lightColours.accentText, lightColours.bg)).toBeCloseTo(4.9, 0);
    expect(contrastRatio(lightColours.onInverseMuted, lightColours.inverse)).toBeCloseTo(8.3, 0);
    // The reason accentText exists: champagne itself fails as text on ivory.
    expect(contrastRatio(lightColours.accent, lightColours.bg)).toBeLessThan(2);
  });
});

describe('evaluateContrast on altered tokens (guards the guard)', () => {
  const withOverride = (overrides: Partial<ColourTokens>): ColourTokens => ({
    ...lightColours,
    ...overrides,
  });

  it('should fail accentText when champagne is used as text on ivory', () => {
    const failures = findContrastFailures(withOverride({ accentText: lightColours.accent }));
    expect(failures.map((failure) => failure.rule.id)).toContain('accentText-on-bg');
  });

  it('should fail a control boundary that is too faint for 3:1', () => {
    const failures = findContrastFailures(withOverride({ borderStrong: '#C4C7C7' }));
    expect(failures.map((failure) => failure.rule.id)).toContain('borderStrong-on-surface');
  });

  it('should fail the muted band text the Figma frame shipped (#474746 on black)', () => {
    const failures = findContrastFailures(withOverride({ onInverseMuted: '#474746' }));
    expect(failures.map((failure) => failure.rule.id)).toContain('onInverseMuted-on-inverse');
  });

  it('should fail tinted status text when the tint is too strong', () => {
    const failures = findContrastFailures(withOverride({ dangerTint: 'rgba(179, 38, 30, 0.9)' }));
    expect(failures.map((failure) => failure.rule.id)).toContain('danger-on-dangerTint');
  });

  it('should report the measured ratio and floor of each failure', () => {
    const [failure] = findContrastFailures(withOverride({ textSecondary: '#CCCCCC' }));
    expect(failure?.ratio).toBeLessThan(failure?.rule.floor ?? 0);
    expect(failure?.passes).toBe(false);
  });

  it('should return one result per rule, passing or not', () => {
    expect(evaluateContrast(lightColours)).toHaveLength(CONTRAST_RULES.length);
  });

  it('should blend a translucent background over the page colour before measuring', () => {
    // dangerTint over bg is a pale pink, so danger text on it is a little weaker than on bg itself.
    const results = evaluateContrast(lightColours);
    const onBg = results.find((result) => result.rule.id === 'danger-on-bg');
    const onTint = results.find((result) => result.rule.id === 'danger-on-dangerTint');
    expect(onBg).toBeDefined();
    expect(onTint).toBeDefined();
    expect(onTint?.ratio ?? 0).toBeLessThan(onBg?.ratio ?? 0);
  });
});

describe('chart series contrast', () => {
  it.each(['light', 'dark'] as const)(
    'should keep every series at 3:1 or better against bg and surface in the %s theme',
    (theme) => {
      const colours = theme === 'light' ? lightColours : darkColours;
      for (const series of chart[theme].series) {
        expect(contrastRatio(series, colours.bg), series).toBeGreaterThanOrEqual(
          BOUNDARY_CONTRAST_FLOOR,
        );
        expect(contrastRatio(series, colours.surface), series).toBeGreaterThanOrEqual(
          BOUNDARY_CONTRAST_FLOOR,
        );
      }
    },
  );

  it.each(['light', 'dark'] as const)(
    'should keep every pair of series visibly different in lightness in the %s theme',
    (theme) => {
      const { series } = chart[theme];
      for (let first = 0; first < series.length; first += 1) {
        for (let second = first + 1; second < series.length; second += 1) {
          const ratio = contrastRatio(series[first] ?? '', series[second] ?? '');
          expect(ratio, `${series[first]} vs ${series[second]}`).toBeGreaterThanOrEqual(1.2);
        }
      }
    },
  );
});
