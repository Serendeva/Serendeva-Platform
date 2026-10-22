import {
  COMPLETE_IF_OWNER_SCRIPT,
  DELETE_IF_EQUALS_SCRIPT,
  RELEASE_IF_OWNER_SCRIPT,
} from '../idempotency.service';

/** In-memory stand-in for the slice of ioredis the idempotency store uses (set NX EX / get / del). */
export class FakeRedis {
  readonly store = new Map<string, { value: string; ttl: number }>();
  /** Set to make every call reject, simulating an outage. */
  failWith: Error | null = null;
  /** When true, every call stays pending forever, like ioredis queueing commands for a dead server. */
  hang = false;
  /** Like `hang` / `failWith`, but only for `get` (a claim succeeds or is refused, then the read goes wrong). */
  hangGet = false;
  failGetWith: Error | null = null;
  /** Runs once, right after the next failed `set ... NX`, to simulate a concurrent change. */
  afterFailedClaim: (() => void) | null = null;
  /** Runs once, right after the next `get`, to simulate a concurrent change between read and write. */
  afterGet: (() => void) | null = null;

  async set(key: string, value: string, mode: 'EX', ttl: number, nx?: 'NX'): Promise<'OK' | null> {
    await this.check();
    if (nx === 'NX' && this.store.has(key)) {
      const hook = this.afterFailedClaim;
      this.afterFailedClaim = null;
      hook?.();
      return null;
    }
    expectEx(mode);
    this.store.set(key, { value, ttl });
    return 'OK';
  }

  async get(key: string): Promise<string | null> {
    await this.check();
    if (this.hangGet) await new Promise<never>(() => undefined);
    if (this.failGetWith) throw this.failGetWith;
    const value = this.store.get(key)?.value ?? null;
    const hook = this.afterGet;
    this.afterGet = null;
    hook?.();
    return value;
  }

  async del(key: string): Promise<number> {
    await this.check();
    return this.store.delete(key) ? 1 : 0;
  }

  /** Mirrors the two Lua scripts: act only when the stored value carries the caller's token. */
  async eval(script: string, _numKeys: number, key: string, ...args: string[]): Promise<number> {
    await this.check();
    const current = this.store.get(key)?.value;
    if (script === COMPLETE_IF_OWNER_SCRIPT) {
      const [needle = '', value = '', ttl = '0'] = args;
      if (current !== undefined && !current.includes(needle)) return 0;
      this.store.set(key, { value, ttl: Number(ttl) });
      return 1;
    }
    if (script === RELEASE_IF_OWNER_SCRIPT) {
      const [needle = ''] = args;
      if (current === undefined || !current.includes(needle)) return 0;
      this.store.delete(key);
      return 1;
    }
    if (script === DELETE_IF_EQUALS_SCRIPT) {
      const [expected = ''] = args;
      if (current === undefined || current !== expected) return 0;
      this.store.delete(key);
      return 1;
    }
    throw new Error('FakeRedis: unknown script');
  }

  private async check(): Promise<void> {
    if (this.hang) await new Promise<never>(() => undefined);
    if (this.failWith) throw this.failWith;
  }
}

function expectEx(mode: string): void {
  if (mode !== 'EX') throw new Error('FakeRedis only supports EX');
}
