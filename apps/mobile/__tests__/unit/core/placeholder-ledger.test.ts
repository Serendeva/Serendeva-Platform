import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

/**
 * DESIGN_SYSTEM.md §7.7: no screen shows invented or "not connected yet" data as if it were
 * real, and the placeholder ledger is empty at the release candidate. A field the API does not
 * send is left out of the screen, not filled with a stand-in. This fails if a placeholder file
 * or a marked stand-in comes back.
 */
const SRC = join(__dirname, '../../../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = sourceFiles(SRC);

describe('the placeholder ledger', () => {
  it('has no placeholders file in the app', () => {
    const found = files
      .filter(path => /(^|\/)placeholders\.tsx?$/.test(path))
      .map(path => relative(SRC, path));

    expect(found).toEqual([]);
  });

  it('has no stand-in marked "placeholder:" and none of the old stand-in lines', () => {
    const standIn =
      /\/\/\s*placeholder:|\b[A-Z_]+_PLACEHOLDERS\s*=\s*\{|Weather isn’t connected yet|Not recorded yet|Season not set/;
    const found = files
      .filter(path => standIn.test(readFileSync(path, 'utf8')))
      .map(path => relative(SRC, path));

    expect(found).toEqual([]);
  });
});
