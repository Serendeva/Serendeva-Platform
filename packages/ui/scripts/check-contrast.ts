/**
 * Prints the contrast report for both themes and exits non-zero if any pair is below its floor.
 * The same rules run in `pnpm test`; this script is for reading the numbers (and for CI logs).
 */
import { formatContrastReport } from '../src/contrast/contrast-report';
import { evaluateContrast } from '../src/contrast/contrast-rules';
import { darkColours, lightColours } from '../src/tokens/colour';

const themes = [
  ['light', lightColours],
  ['dark', darkColours],
] as const;

let failed = false;
for (const [name, colours] of themes) {
  const results = evaluateContrast(colours);
  process.stdout.write(`${formatContrastReport(name, results)}\n\n`);
  failed ||= results.some((result) => !result.passes);
}

process.exit(failed ? 1 : 0);
