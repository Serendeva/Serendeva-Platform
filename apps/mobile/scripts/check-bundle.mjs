// Bundles the app for iOS and Android and fails on output that is known to crash at startup.
//
// Jest cannot catch this class of bug: it never runs the real Metro bundle on Hermes. The first run
// on a phone crashed with "undefined is not a function" because `three`'s CommonJS entry calls
// process.emitWarning, which React Native does not have. A bundle that does not build, or that
// contains one of the patterns below, is caught here in CI instead of on someone's device.
//
// Add a pattern whenever a startup crash is traced to a library: { text, why }.
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FORBIDDEN = [
  {
    text: 'three/build/three.cjs',
    why: 'three.cjs calls process.emitWarning, which React Native lacks; metro.config.js must resolve `three` to three.module.js',
  },
  {
    text: 'process.emitWarning(',
    why: 'React Native has no process.emitWarning, so the call throws when the module loads',
  },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield path;
  }
}

const out = mkdtempSync(join(tmpdir(), 'serendeva-bundle-'));
try {
  execFileSync(
    'npx',
    [
      'expo',
      'export',
      '--platform',
      'ios',
      '--platform',
      'android',
      '--no-bytecode',
      '--output-dir',
      out,
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
    },
  );

  const bundles = [...files(out)].filter(path => path.endsWith('.js'));
  if (bundles.length === 0)
    throw new Error('expo export produced no JavaScript bundle');

  const problems = [];
  for (const path of bundles) {
    const code = readFileSync(path, 'utf8');
    for (const { text, why } of FORBIDDEN) {
      if (code.includes(text))
        problems.push(`${path.replace(out, '')}: contains "${text}" (${why})`);
    }
  }
  if (problems.length > 0) {
    console.error(`\nBundle check failed:\n- ${problems.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log(
      `\nBundle check passed: ${bundles.length} bundle(s), no known startup crashes.`,
    );
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
