import {
  CallHandler,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { catchError, from, mergeMap, Observable, of, throwError, throwIfEmpty } from 'rxjs';
import type { AuthUser } from '../decorators/current-user.decorator';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from './idempotency.exceptions';
import {
  collectUploadedFiles,
  fingerprintRequest,
  parseIdempotencyKey,
} from './idempotency.fingerprint';
import { IdempotencyService, type BeginResult } from './idempotency.service';

/**
 * Makes a retried request safe (API_DESIGN.md §1): with an `Idempotency-Key` header, the first
 * successful response is stored and replayed for retries, a different request on the same key is
 * refused, and a retry that overlaps the first request is told to come back. Enable it per route
 * with `@Idempotent()`.
 *
 * It sits inside the global `TransformInterceptor`, so what it stores and replays is the controller's
 * raw return value, and a replay is wrapped in the normal envelope. Nest sets the route's fixed status
 * (`@HttpCode`, or 201 for POST) before interceptors run and a replay does not change it, which is
 * why only the body is stored.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(private readonly idempotency: IdempotencyService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthUser }>();
    const res = http.getResponse<Response>();

    const key = parseIdempotencyKey(req.headers['idempotency-key']);
    const userId = req.user?.id;
    if (key === undefined || userId === undefined) return next.handle();

    const fingerprint = fingerprintRequest({
      method: req.method,
      url: req.originalUrl,
      body: req.body,
      files: collectUploadedFiles(req),
    });

    let begun: BeginResult;
    try {
      begun = await this.idempotency.begin(userId, key, fingerprint);
    } catch (err) {
      if (err instanceof IdempotencyInProgressException) res.setHeader('Retry-After', '1');
      if (
        err instanceof IdempotencyInProgressException ||
        err instanceof IdempotencyConflictException
      ) {
        throw err;
      }
      // Redis is unreachable: a rare duplicate beats refusing every write.
      this.logger.warn(
        `Idempotency store unavailable, continuing without it: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      return next.handle();
    }

    if (begun.kind === 'replay') {
      res.setHeader('Idempotent-Replayed', 'true');
      return of(begun.body);
    }
    const { token } = begun;

    return next.handle().pipe(
      // Nest turns a handler that finishes without a value into a 500; make that a failure here too,
      // so the catchError below releases the key instead of leaving it in progress.
      throwIfEmpty(() => new InternalServerErrorException('Handler produced no response')),
      // Before the store step below, so a storage hiccup never releases a finished request's key.
      catchError((err: unknown) =>
        from(this.idempotency.abandon(userId, key, token)).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
      mergeMap(async (body: unknown) => {
        await this.idempotency.complete(userId, key, token, fingerprint, body);
        return body;
      }),
    );
  }
}
