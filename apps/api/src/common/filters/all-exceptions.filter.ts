import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ErrorResponse } from '@serendeva/types';
import { ERROR_CODES } from '../constants/error-codes.constant';
import { hasErrorCode } from '../exceptions/has-error-code.interface';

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
    const { code, message } = this.describe(exception, status);

    if (status >= 500) {
      this.logger.error(
        `${req.method} ${req.url} -> ${status}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const body: ErrorResponse = {
      success: false,
      error: { code, message, timestamp: new Date().toISOString(), path: req.url },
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
      return {
        code: hasErrorCode(exception) ? exception.code : this.codeForStatus(status),
        message: Array.isArray(raw) ? raw.join(', ') : raw,
      };
    }
    return { code: ERROR_CODES.INTERNAL, message: 'Internal server error' };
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
      case 429:
        return ERROR_CODES.RATE_LIMITED;
      case 503:
        return ERROR_CODES.SERVICE_UNAVAILABLE;
      default:
        return ERROR_CODES.INTERNAL;
    }
  }
}
