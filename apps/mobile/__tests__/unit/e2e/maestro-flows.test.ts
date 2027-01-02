import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const appRoot = path.resolve(__dirname, '../../..');
const flowsRoot = path.join(appRoot, '.maestro');
const sourceRoot = path.join(appRoot, 'src');

function filesUnder(dir: string, extensions: readonly string[]): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return filesUnder(full, extensions);
    return extensions.includes(path.extname(name)) ? [full] : [];
  });
}

/**
 * The app's own ids a flow taps or waits on, on their own line (`id: sign-in-email`) or inline
 * (`tapOn: {id: sign-in-email}`). System ids, such as the photo picker's, carry a colon.
 */
function idsInFlows(): string[] {
  const ids = filesUnder(flowsRoot, ['.yaml', '.yml']).flatMap(file =>
    [
      ...readFileSync(file, 'utf8').matchAll(
        /(?:^|[\s{,])id:\s*["']?([^"'\s,}]+)/gm,
      ),
    ].map(match => match[1] ?? ''),
  );
  return [...new Set(ids)].filter(id => id !== '' && !id.includes(':'));
}

describe('Maestro flows (.maestro/)', () => {
  it('only tap ids the app still sets, so renaming one fails here and not on a device', () => {
    const source = filesUnder(sourceRoot, ['.ts', '.tsx'])
      .map(file => readFileSync(file, 'utf8'))
      .join('\n');
    const ids = idsInFlows();

    expect(ids.length).toBeGreaterThan(0);
    const missing = ids.filter(id => !source.includes(`testID="${id}"`));
    expect(missing).toEqual([]);
  });
});
