import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, Observable } from 'rxjs';
import type { Request } from 'express';
import type { SuccessResponse } from '@serendeva/types';

/** Wraps controller return values in the standard { success: true, data, meta? } envelope. */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, SuccessResponse<T> | T> {
  intercept(ctx: ExecutionContext, next: CallHandler<T>): Observable<SuccessResponse<T> | T> {
    const url = ctx.switchToHttp().getRequest<Request>().url;
    return next.handle().pipe(
      map((data) => {
        // Health probes stay bare `{ status: "ok" }` (OPERATIONS_AND_RELIABILITY.md §2).
        if (url.startsWith('/health')) return data;
        // Pass through payloads that are already enveloped.
        if (data && typeof data === 'object' && 'success' in data) {
          return data as unknown as SuccessResponse<T>;
        }
        return { success: true, data } as SuccessResponse<T>;
      }),
    );
  }
}
