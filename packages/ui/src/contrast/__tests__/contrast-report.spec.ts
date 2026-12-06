import { describe, expect, it } from 'vitest';

import { lightColours } from '../../tokens/colour';
import { formatContrastReport } from '../contrast-report';
import { evaluateContrast } from '../contrast-rules';

describe('formatContrastReport', () => {
  it('should list every rule with its ratio and floor, marking passes', () => {
    const results = evaluateContrast(lightColours);
    const report = formatContrastReport('light', results);

    expect(report).toContain('light theme');
    expect(report).toContain('text-on-bg');
    expect(report).toMatch(/pass\s+text-on-bg\s+\d+\.\d{2}:1\s+\(needs 4\.5:1\)/);
    expect(report.split('\n').filter((line) => line.includes(' pass '))).toHaveLength(
      results.length,
    );
  });

  it('should mark failing rules and count them in the summary', () => {
    const results = evaluateContrast({ ...lightColours, accentText: lightColours.accent });
    const report = formatContrastReport('light', results);

    expect(report).toMatch(/FAIL\s+accentText-on-bg/);
    expect(report).toMatch(/\d+ of \d+ pairs fail/);
  });

  it('should say all pairs pass when none fail', () => {
    const report = formatContrastReport('dark', evaluateContrast(lightColours));
    expect(report).toMatch(/all \d+ pairs pass/);
  });
});
