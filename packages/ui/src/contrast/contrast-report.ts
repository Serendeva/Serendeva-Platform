import type { ContrastResult } from './contrast-rules';

/** One block of human-readable output for a theme: a line per rule, then a summary line. */
export function formatContrastReport(theme: string, results: readonly ContrastResult[]): string {
  const idWidth = Math.max(...results.map((result) => result.rule.id.length));
  const lines = results.map(({ rule, ratio, passes }) => {
    const status = passes ? 'pass' : 'FAIL';
    const measured = `${ratio.toFixed(2)}:1`.padEnd(8);
    return `  ${status}  ${rule.id.padEnd(idWidth)}  ${measured} (needs ${rule.floor}:1)`;
  });

  const failing = results.filter((result) => !result.passes).length;
  const summary =
    failing === 0
      ? `  all ${results.length} pairs pass`
      : `  ${failing} of ${results.length} pairs fail`;

  return [`Contrast, ${theme} theme`, ...lines, summary].join('\n');
}
