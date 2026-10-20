/** In-memory stand-in for the slice of ioredis the idempotency store uses (set NX EX / get / del). */
export class FakeRedis {
  readonly store = new Map<string, { value: string; ttl: number }>();
  /** Set to make every call reject, simulating an outage. */
  failWith: Error | null = null;
  /** Runs once, right after the next failed `set ... NX`, to simulate a concurrent change. */
  afterFailedClaim: (() => void) | null = null;

  async set(key: string, value: string, mode: 'EX', ttl: number, nx?: 'NX'): Promise<'OK' | null> {
    this.check();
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
    this.check();
    return this.store.get(key)?.value ?? null;
  }

  async del(key: string): Promise<number> {
    this.check();
    return this.store.delete(key) ? 1 : 0;
  }

  private check(): void {
    if (this.failWith) throw this.failWith;
  }
}

function expectEx(mode: string): void {
  if (mode !== 'EX') throw new Error('FakeRedis only supports EX');
}
