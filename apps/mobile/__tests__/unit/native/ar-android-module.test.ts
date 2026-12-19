import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
  AR_BRIDGE_VERSION,
  AR_ERROR_CODES,
  AR_NATIVE_MODULE_NAME,
  AR_UNSUPPORTED_REASONS,
} from '../../../src/native/ar';

// CI does not compile Kotlin, so these tests are the only thing that notices when the Android module
// (BL-078) and the TypeScript contract (src/native/ar/types.ts) stop agreeing. They read the source.

const KOTLIN_DIR = join(
  __dirname,
  '../../../modules/ar-try-on/android/src/main/java/expo/modules/artryon',
);
const TYPES_SOURCE = readFileSync(
  join(__dirname, '../../../src/native/ar/types.ts'),
  'utf8',
);

function readKotlin(file: string): string {
  return readFileSync(join(KOTLIN_DIR, file), 'utf8');
}

/** The names inside `enum class <name> { ... }`. */
function kotlinEnumMembers(source: string, name: string): string[] {
  const body = new RegExp(`enum class ${name}\\s*\\{([^}]*)\\}`).exec(source);
  if (body === null) throw new Error(`enum class ${name} not found`);
  return body[1].split(/[\s,;]+/).filter(member => /^[A-Z_]+$/.test(member));
}

/** The quoted names of `export type <name> = 'A' | 'B';`. */
function unionMembers(source: string, name: string): string[] {
  const body = new RegExp(`export type ${name} =\\s*([^;]+);`).exec(source);
  if (body === null) throw new Error(`type ${name} not found`);
  return [...body[1].matchAll(/'([A-Z_]+)'/g)].map(match => match[1]);
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe('the Android ArTryOn module against the AR bridge contract', () => {
  const moduleSource = readKotlin('ArTryOnModule.kt');
  const typesSource = readKotlin('ArTypes.kt');

  it('should report the contract version and register under the contract name', () => {
    expect(/const val AR_BRIDGE_VERSION = (\d+)/.exec(moduleSource)?.[1]).toBe(
      String(AR_BRIDGE_VERSION),
    );
    expect(/const val AR_MODULE_NAME = "(\w+)"/.exec(moduleSource)?.[1]).toBe(
      AR_NATIVE_MODULE_NAME,
    );
  });

  it('should reject with exactly the error codes of AR_ERROR_CODES', () => {
    expect(sorted(kotlinEnumMembers(typesSource, 'ArErrorCode'))).toEqual(
      sorted(AR_ERROR_CODES),
    );
  });

  it.each([
    ['ArSessionState', 'ArSessionState'],
    ['ArTrackingState', 'ArTrackingState'],
    ['ArTrackingReason', 'ArTrackingReason'],
  ])('should use exactly the values of the %s type', (kotlinName, tsName) => {
    expect(sorted(kotlinEnumMembers(typesSource, kotlinName))).toEqual(
      sorted(unionMembers(TYPES_SOURCE, tsName)),
    );
  });

  it('should report only device-side unsupported reasons, all of them valid', () => {
    const reasons = kotlinEnumMembers(typesSource, 'ArUnsupportedReason');
    // MODULE_MISSING and VERSION_MISMATCH are decided by the JS side, never by the module.
    expect(sorted(reasons)).toEqual([
      'DEVICE_UNSUPPORTED',
      'SERVICES_NOT_INSTALLED',
      'SERVICES_UPDATE_REQUIRED',
    ]);
    for (const reason of reasons) {
      expect(AR_UNSUPPORTED_REASONS).toContain(reason);
    }
  });

  it('should expose every call and event of the contract and a view', () => {
    const calls = [...moduleSource.matchAll(/AsyncFunction\("(\w+)"\)/g)].map(
      match => match[1],
    );
    // docs/AR_BRIDGE.md section 4.
    expect(sorted(calls)).toEqual(
      sorted([
        'getAvailability',
        'startSession',
        'pauseSession',
        'resumeSession',
        'stopSession',
        'loadModel',
        'unloadModel',
        'placeModel',
        'updateNode',
        'removeNode',
      ]),
    );
    const events = /Events\(([^)]*)\)/.exec(moduleSource)?.[1] ?? '';
    expect(
      sorted([...events.matchAll(/"(\w+)"/g)].map(match => match[1])),
    ).toEqual(
      sorted([
        'sessionStateChanged',
        'trackingChanged',
        'planesChanged',
        'frameStats',
      ]),
    );
    expect(moduleSource).toContain('View(ArTryOnView::class)');
  });

  it('should not claim body tracking, which ARCore does not have', () => {
    expect(moduleSource).toMatch(/"canAnchorToBody" to false/);
  });

  it('should ship no debug or temporary code', () => {
    const files = readdirSync(KOTLIN_DIR).filter(file => file.endsWith('.kt'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readKotlin(file)).not.toMatch(
        /TEMPORARY|debugLog|debugShow|AR_HARNESS/,
      );
    }
  });
});
