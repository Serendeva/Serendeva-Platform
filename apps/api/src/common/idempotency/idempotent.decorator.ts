import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { ApiConflictResponse, ApiHeader } from '@nestjs/swagger';
import { IdempotencyInterceptor } from './idempotency.interceptor';

/**
 * Lets a create-style POST accept an optional `Idempotency-Key` header (see IdempotencyInterceptor).
 * Not for routes whose status varies per call (`@Res({ passthrough })`): only the body is replayed.
 * The route must return a value: a replay of `undefined` comes back as `data: null`, not as the
 * first response's missing `data`.
 * On an upload route, place it ABOVE `@UseInterceptors(FileInterceptor(...))`: decorators apply
 * bottom-up, so the file parser then runs first and the request fingerprint sees the uploaded bytes.
 */
export const Idempotent = (): MethodDecorator =>
  applyDecorators(
    UseInterceptors(IdempotencyInterceptor),
    ApiHeader({
      name: 'Idempotency-Key',
      required: false,
      description:
        'Client-generated UUID. A retry with the same key and request returns the first response (24 h).',
    }),
    ApiConflictResponse({
      description:
        'IDEMPOTENCY_CONFLICT (key reused for a different request) or IDEMPOTENCY_IN_PROGRESS (first request still running)',
    }),
  );
