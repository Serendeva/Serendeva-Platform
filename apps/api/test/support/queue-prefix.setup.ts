import { expect } from 'vitest';

// Every e2e file gets its own BullMQ namespace. The files share one Redis, and several start a stub
// worker on a real queue ("avatar", "garment", "outfit"): without this, a worker started by one file
// takes the jobs another file just queued, and that file sees its job already PROCESSING.
// Unit specs get one too, which is harmless. The production default (no prefix) is unchanged.
const file = expect.getState().testPath ?? String(process.pid);
const name = file.replace(/^.*\/(src|test)\//, '').replace(/[^a-zA-Z0-9]+/g, '-');
process.env.QUEUE_PREFIX = `t-${name}`.slice(0, 80);
