import * as Sentry from '@sentry/nestjs';
import type { Request } from 'express';
import { getTraceId } from '../../common/http/trace-id.util';

/**
 * Sends one unexpected server-side failure to Sentry, tagged with the request id the HTTP logger prints
 * (so the event can be matched to the log lines) and the signed-in user's id. Nothing else is attached.
 * Never throws: error reporting must not be able to break the request it is reporting on.
 */
export function reportUnexpectedError(exception: unknown, req: Request): void {
  try {
    if (!Sentry.isInitialized()) return;
    Sentry.withScope((scope) => {
      const requestId = getTraceId(req);
      if (requestId !== 'unknown') scope.setTag('request_id', requestId);
      const userId = (req as Request & { user?: { id?: unknown } }).user?.id;
      if (typeof userId === 'string') scope.setUser({ id: userId });
      Sentry.captureException(exception);
    });
  } catch {
    // Swallowed on purpose.
  }
}
