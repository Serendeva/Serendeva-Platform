/** Writes `dist/tokens.css`, the file web apps import as `@serendeva/ui/tokens.css`. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { renderTokensCss } from '../src/css/render-tokens-css';

const output = resolve(__dirname, '../dist/tokens.css');

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, renderTokensCss(), 'utf8');
process.stdout.write(`Wrote ${output}\n`);
