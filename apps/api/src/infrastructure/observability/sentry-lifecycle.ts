import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

/** How long shutdown waits for queued events to be delivered before giving up. */
export const SENTRY_FLUSH_TIMEOUT_MS = 2000;

/** Flushes pending events on SIGTERM (`enableShutdownHooks`), so the crash that restarts a container is still reported. */
@Injectable()
export class SentryLifecycle implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    try {
      if (Sentry.isInitialized()) await Sentry.close(SENTRY_FLUSH_TIMEOUT_MS);
    } catch {
      // Shutting down anyway.
    }
  }
}
