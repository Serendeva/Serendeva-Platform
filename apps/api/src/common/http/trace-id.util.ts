import type { Request } from 'express';

/** The per-request id assigned by the HTTP logger (pino-http); stamped onto job envelopes for tracing. */
export function getTraceId(req: Request): string {
  const traceId = (req as Request & { id?: string | number }).id?.toString();
  return traceId?.trim() ? traceId : 'unknown';
}
