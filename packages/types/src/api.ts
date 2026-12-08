import { z } from 'zod';

/**
 * Standard response envelope (AGENTS/API_DESIGN.md, CLAUDE.md).
 * Success: { success: true, data, meta? } · Error: { success: false, error }
 */

export interface PaginationMeta {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

export interface SuccessResponse<T> {
  readonly success: true;
  readonly data: T;
  readonly meta?: { readonly pagination?: PaginationMeta } & Record<string, unknown>;
}

export interface ApiError {
  readonly code: string;
  readonly message: string;
  readonly timestamp: string;
  readonly path: string;
  readonly details?: unknown;
}

export interface ErrorResponse {
  readonly success: false;
  readonly error: ApiError;
}

export type ApiResponse<T> = SuccessResponse<T> | ErrorResponse;

/**
 * The last page a list route accepts. With the 100-item page cap this is an offset of 10 million rows, far
 * past any real list, and small enough for the database to take as an offset: `page=9223372036854775808`
 * used to reach it and answer 500 (found by `pnpm qa:api-fuzz`).
 */
export const MAX_PAGE = 100_000;

/** Pagination query params — max 100 items/page (CLAUDE.md). */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
