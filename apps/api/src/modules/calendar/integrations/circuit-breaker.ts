export class CircuitOpenError extends Error {
  constructor() {
    super('Circuit is open.');
    this.name = 'CircuitOpenError';
  }
}

export interface CircuitBreakerOptions {
  /** Rolling window the error rate is measured over. */
  readonly windowMs: number;
  /** Error rate (0-1) at which the circuit opens. */
  readonly errorThreshold: number;
  /** Calls needed in the window before the rate is trusted -- one early failure must not trip it. */
  readonly minimumCalls: number;
  /** How long the circuit stays open before letting a single trial call through. */
  readonly resetMs: number;
}

/**
 * Minimal rolling-window circuit breaker (OPERATIONS_AND_RELIABILITY.md §7: 50% errors / 30 s).
 * While open, calls fail immediately instead of each one waiting out the provider timeout.
 */
export class CircuitBreaker {
  private outcomes: { readonly at: number; readonly ok: boolean }[] = [];
  private openedAt: number | null = null;
  private trialInFlight = false;

  constructor(
    private readonly options: CircuitBreakerOptions,
    private readonly now: () => number = Date.now,
  ) {}

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const isTrial = this.openedAt !== null;
    if (isTrial) {
      const stillOpen = this.now() - (this.openedAt ?? 0) < this.options.resetMs;
      if (stillOpen || this.trialInFlight) throw new CircuitOpenError();
      this.trialInFlight = true;
    }

    try {
      const result = await fn();
      if (isTrial) this.close();
      else this.record(true);
      return result;
    } catch (err) {
      if (isTrial) this.openedAt = this.now();
      else this.record(false);
      throw err;
    } finally {
      if (isTrial) this.trialInFlight = false;
    }
  }

  private record(ok: boolean): void {
    const now = this.now();
    this.outcomes = this.outcomes.filter((o) => now - o.at < this.options.windowMs);
    this.outcomes.push({ at: now, ok });

    const failures = this.outcomes.filter((o) => !o.ok).length;
    if (
      this.outcomes.length >= this.options.minimumCalls &&
      failures / this.outcomes.length >= this.options.errorThreshold
    ) {
      this.openedAt = now;
    }
  }

  private close(): void {
    this.openedAt = null;
    this.outcomes = [];
  }
}
