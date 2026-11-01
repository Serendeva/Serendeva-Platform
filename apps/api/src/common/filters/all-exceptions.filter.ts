import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ZodValidationException } from 'nestjs-zod';
import type { Request, Response } from 'express';
import type { ApiError, ErrorResponse } from '@serendeva/types';
import { redactSensitiveQuery } from '../../config/http-logger.config';
import { ERROR_CODES } from '../constants/error-codes.constant';
import { hasErrorCode } from '../exceptions/has-error-code.interface';
import { reportUnexpectedError } from '../../infrastructure/observability/sentry-report';

/**
 * What the person is told when a rate limit stops them. The throttler's own text is its class name
 * ("ThrottlerException: Too Many Requests"), which is an implementation detail, not a message.
 */
const RATE_LIMITED_MESSAGE = 'Too many requests. Please wait a moment and try again.';

/** Global filter — shapes every error into the standard { success: false, error } envelope. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    // Health probes stay bare (OPERATIONS_AND_RELIABILITY.md §2): a failing readiness check must
    // report *which* dependency is down, not a generic error envelope.
    if (exception instanceof HttpException && req.url.startsWith('/health')) {
      res.status(status).json(exception.getResponse());
      return;
    }

    const { code, message } = this.describe(exception, status);

    if (status >= 500) {
      // The query can carry an OAuth `code` and `state`: log it through the same redaction as the request log.
      this.logger.error(
        `${req.method} ${redactSensitiveQuery(req.url)} -> ${status}`,
        stackForLog(exception),
      );
      // Only failures that are our fault. Every 4xx (validation, auth, 404, 409, 429) is the caller's.
      reportUnexpectedError(exception, req);
    }

    const body: ErrorResponse = {
      success: false,
      error: {
        code,
        message,
        timestamp: new Date().toISOString(),
        path: req.url,
        ...this.detailsOf(exception),
      },
    };
    res.status(status).json(body);
  }

  private describe(exception: unknown, status: number): { code: string; message: string } {
    if (exception instanceof HttpException) {
      const resp = exception.getResponse();
      const raw =
        typeof resp === 'string'
          ? resp
          : ((resp as { message?: string | string[] }).message ?? exception.message);
      const text = Array.isArray(raw) ? raw.join(', ') : raw;
      return {
        code: hasErrorCode(exception) ? exception.code : this.codeFor(status, raw),
        // Only the throttler's bare 429; a domain 429 (queue full, daily limit) keeps its own wording.
        message: status === 429 && !hasErrorCode(exception) ? RATE_LIMITED_MESSAGE : text,
      };
    }
    return { code: ERROR_CODES.INTERNAL, message: 'Internal server error' };
  }

  /** Per-field issues for request validation failures (paths and rule messages only, never values). */
  private detailsOf(exception: unknown): Pick<ApiError, 'details'> {
    if (!(exception instanceof ZodValidationException)) return {};
    const { issues } = exception.getZodError() as { issues?: ZodIssueLike[] };
    if (!Array.isArray(issues)) return {};
    return { details: issues.map((i) => ({ field: i.path.join('.'), message: safeMessage(i) })) };
  }

  /** Multer's oversize-file rejection is a bare 413 'File too large': give it the documented upload code. */
  private codeFor(status: number, message: unknown): string {
    if (status === 413 && message === 'File too large') return 'FILE_TOO_LARGE';
    return this.codeForStatus(status);
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case 400:
        return ERROR_CODES.VALIDATION;
      case 401:
        return ERROR_CODES.UNAUTHORIZED;
      case 403:
        return ERROR_CODES.FORBIDDEN;
      case 404:
        return ERROR_CODES.NOT_FOUND;
      case 409:
        return ERROR_CODES.CONFLICT;
      case 413:
        return ERROR_CODES.PAYLOAD_TOO_LARGE;
      case 429:
        return ERROR_CODES.RATE_LIMITED;
      case 503:
        return ERROR_CODES.SERVICE_UNAVAILABLE;
      default:
        return ERROR_CODES.INTERNAL;
    }
  }
}

/**
 * The stack to log for an unexpected error. A Prisma client error's message quotes the whole call it
 * rejected -- `create`/`update` data included -- so logging it verbatim would write a user's body
 * measurements, password hash or tokens to the log whenever a query is malformed (SECURITY.md §4.2).
 * For those, keep the error class, its code and the stack frames (where it happened) and drop the
 * message.
 */
export function stackForLog(exception: unknown): string | undefined {
  if (!(exception instanceof Error)) return undefined;
  if (!exception.name.startsWith('PrismaClient')) return exception.stack;
  const code = (exception as { code?: unknown }).code;
  const frames = (exception.stack ?? '').split('\n').filter((line) => line.startsWith('    at '));
  const head = `${exception.name}${typeof code === 'string' ? ` (${code})` : ''}: message withheld, it quotes the query arguments`;
  return [head, ...frames].join('\n');
}

interface ZodIssueLike {
  readonly code: string;
  readonly path: (string | number)[];
  readonly message: string;
  readonly options?: readonly unknown[];
}

/** Zod's enum message embeds the rejected value ("received 'x'"); list the allowed values instead. */
function safeMessage(issue: ZodIssueLike): string {
  if (issue.code === 'invalid_enum_value' && issue.options) {
    return `Must be one of: ${issue.options.join(', ')}`;
  }
  return issue.message;
}
