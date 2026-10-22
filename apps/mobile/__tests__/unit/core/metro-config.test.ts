import { execFileSync } from 'node:child_process';
import path from 'node:path';

const appRoot = path.resolve(__dirname, '../../..');

/**
 * Runs Metro's config in a plain Node process, the way Metro loads it. Inside Jest's React Native
 * environment the config's own dependencies resolve to their browser builds and fail to parse.
 */
function resolveWithMetroConfig(moduleName: string): unknown {
  const script = `
    const config = require('./metro.config.js');
    const fallback = { type: 'fallback' };
    const result = config.resolver.resolveRequest(
      { resolveRequest: () => fallback },
      ${JSON.stringify(moduleName)},
      'ios',
    );
    process.stdout.write(JSON.stringify(result));
  `;
  return JSON.parse(
    execFileSync(process.execPath, ['-e', script], {
      cwd: appRoot,
      encoding: 'utf8',
    }),
  );
}

describe('metro.config.js', () => {
  it('loads three as an ES module, since three.cjs calls process.emitWarning, which React Native lacks', () => {
    const resolved = resolveWithMetroConfig('three') as {
      type: string;
      filePath: string;
    };

    expect(resolved.type).toBe('sourceFile');
    expect(path.basename(resolved.filePath)).toBe('three.module.js');
  });

  it('leaves every other import to Metro', () => {
    expect(
      resolveWithMetroConfig('three/addons/loaders/GLTFLoader.js'),
    ).toEqual({ type: 'fallback' });
    expect(resolveWithMetroConfig('react-native')).toEqual({
      type: 'fallback',
    });
  });
});
