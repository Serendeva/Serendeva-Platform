// `pnpm dev` runs this app's dev server next to the API and the web app. Expo exits with an error
// when its port is taken ("Input is required, but 'npx expo' is in non-interactive mode") and Turbo
// then stops every other dev task with it, so a Metro you already started in another terminal took
// the API down. When one is already running, say so and leave it alone instead.
import { spawn } from 'node:child_process';

const port = process.env.RCT_METRO_PORT ?? '8081';

async function isMetroRunning() {
  try {
    const response = await fetch(`http://localhost:${port}/status`, {
      signal: AbortSignal.timeout(1500),
    });
    return (await response.text()).includes('packager-status:running');
  } catch {
    return false;
  }
}

if (await isMetroRunning()) {
  console.log(
    `Metro is already running on port ${port}; using it instead of starting another.\n` +
      'Stop that one first if you want this terminal to own the dev server.',
  );
  // Persistent in Turbo's eyes: keep the task alive so the other dev tasks are not stopped with it.
  setInterval(() => {}, 1 << 30);
} else {
  const expo = spawn('npx', ['expo', 'start', ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => expo.kill(signal));
  }
  expo.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
