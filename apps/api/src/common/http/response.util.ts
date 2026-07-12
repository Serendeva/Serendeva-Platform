import type { ErrorResponse, PaginationMeta, SuccessResponse } from '@serendeva/types';

export function success<T>(data: T, meta?: SuccessResponse<T>['meta']): SuccessResponse<T> {
  return meta ? { success: true, data, meta } : { success: true, data };
}

export function paginated<T>(
  data: T,
  pagination: PaginationMeta,
): SuccessResponse<T> {
  return { success: true, data, meta: { pagination } };
}

export function failure(code: string, message: string, path = ''): ErrorResponse {
  return { success: false, error: { code, message, timestamp: new Date().toISOString(), path } };
}
