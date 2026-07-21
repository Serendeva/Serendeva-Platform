import { HttpException } from '@nestjs/common';

/** Implemented by domain exceptions that carry a specific error code (API_DESIGN.md §12) instead of AllExceptionsFilter's generic per-status fallback. */
export interface HasErrorCode {
  readonly code: string;
}

export function hasErrorCode(exception: unknown): exception is HttpException & HasErrorCode {
  return (
    exception instanceof HttpException && typeof (exception as { code?: unknown }).code === 'string'
  );
}
