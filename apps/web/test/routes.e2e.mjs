import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');
const port = 3173;
const origin = `http://127.0.0.1:${port}`;

let server;
let serverOutput = '';

async function waitForServer() {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(origin);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw new Error(`Next dev server did not start.\n${serverOutput}`);
}

before(async () => {
  server = spawn(process.execPath, [nextBin, 'dev', '-p', String(port)], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => {
    serverOutput += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    serverOutput += chunk.toString();
  });
  await waitForServer();
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  server.kill('SIGTERM');
  await new Promise((resolve) => server.once('exit', resolve));
});

const routes = [
  ['/', 'Your Wardrobe, Refined.'],
  ['/register', 'Create account'],
  ['/login', 'Welcome back.'],
  ['/dashboard', 'Dashboard'],
  ['/catalog', 'Catalog'],
  ['/catalog/new', 'Add an item'],
  ['/analytics', 'Analytics'],
  ['/settings', 'Settings'],
  ['/api-keys', 'API keys'],
  ['/privacy', 'Privacy notice'],
  ['/terms', 'Terms of use'],
];

for (const [pathname, expectedText] of routes) {
  test(`${pathname} renders its page`, async () => {
    const response = await fetch(`${origin}${pathname}`);
    const body = await response.text();

    assert.equal(
      response.status,
      200,
      `${pathname} returned ${response.status}.\n${serverOutput.slice(-4_000)}`,
    );
    assert.match(body, new RegExp(expectedText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });
}
