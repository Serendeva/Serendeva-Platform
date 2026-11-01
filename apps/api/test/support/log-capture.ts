import fs from 'node:fs';
import { vi, type MockInstance } from 'vitest';

export interface LogCapture {
  /** Everything written to stdout/stderr since `captureLogs()`, as one string. */
  text(): string;
  stop(): void;
}

/**
 * Captures what the app logs. Two channels exist: Nest's `Logger` goes through `process.stdout` /
 * `process.stderr`, while pino-http (the request log) writes straight to fd 1 with `fs.writeSync`.
 * Both are recorded, and so are `console.*` calls (Vitest swaps the console for its own). A caller must still prove the capture works (assert a line it knows is logged)
 * before trusting an "X never appears" assertion: an empty capture passes vacuously.
 */
export function captureLogs(): LogCapture {
  const chunks: string[] = [];
  const record = (chunk: unknown): void => {
    chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString());
  };
  const spies: MockInstance[] = [];
  for (const stream of [process.stdout, process.stderr]) {
    const original = stream.write.bind(stream) as (...args: unknown[]) => boolean;
    spies.push(
      vi.spyOn(stream, 'write').mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
        record(chunk);
        return original(chunk, ...rest);
      }) as typeof stream.write),
    );
  }
  /* eslint-disable no-console */
  // Vitest swaps the global console for its own, so `console.*` never reaches process.stdout.
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    const original = console[method].bind(console) as (...args: unknown[]) => void;
    spies.push(
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        record(`${args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`);
        original(...args);
      }),
    );
  }
  /* eslint-enable no-console */
  const originalWriteSync = fs.writeSync.bind(fs) as (...args: unknown[]) => number;
  spies.push(
    vi.spyOn(fs, 'writeSync').mockImplementation(((
      fd: number,
      data: unknown,
      ...rest: unknown[]
    ) => {
      if (fd === 1 || fd === 2) record(data);
      return originalWriteSync(fd, data, ...rest);
    }) as typeof fs.writeSync),
  );
  return {
    text: () => chunks.join(''),
    stop: () => spies.forEach((s) => s.mockRestore()),
  };
}
