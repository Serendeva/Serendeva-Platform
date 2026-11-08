import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { cleanupOpenApiDoc, ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { TransformInterceptor } from '../../../common/interceptors/transform.interceptor';
import { DataExportController } from '../data-export.controller';
import { DataExportService } from '../data-export.service';
import {
  ExportAlreadyRunningException,
  ExportNotFoundException,
  ExportQuotaExceededException,
} from '../exceptions/data-export.exceptions';

/** Stands in for the real JWT strategy: `Bearer <userId>` authenticates as that user. */
class FakeJwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const [scheme, userId] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !userId) throw new UnauthorizedException();
    req.user = { id: userId, role: 'CONSUMER' };
    return true;
  }
}

const STATUS = {
  id: 'exp_1',
  status: 'PENDING',
  requestedAt: '2026-10-23T08:00:00.000Z',
  readyAt: null,
  expiresAt: null,
  downloadUrl: null,
};

describe('DataExportController (HTTP)', () => {
  let app: INestApplication;
  const service = { request: vi.fn(), getLatest: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DataExportController],
      providers: [
        { provide: DataExportService, useValue: service },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwtGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('documents both routes in OpenAPI behind the bearer scheme', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('test').addBearerAuth().build(),
      ),
    );
    const item = doc.paths['/api/v1/users/me/data-export'];
    expect(Object.keys(item ?? {}).sort()).toEqual(['get', 'post']);
    for (const operation of Object.values(item ?? {})) {
      expect(JSON.stringify((operation as { security?: unknown }).security)).toContain('bearer');
    }
  });

  it('POST starts an export for the token owner and answers 202 in the envelope', async () => {
    service.request.mockResolvedValue(STATUS);

    const res = await http()
      .post('/api/v1/users/me/data-export')
      .set(auth)
      .send({ userId: 'usr_other' });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ success: true, data: STATUS });
    expect(service.request).toHaveBeenCalledWith('usr_1', expect.any(String));
  });

  it('GET answers with the latest export of the token owner', async () => {
    service.getLatest.mockResolvedValue({ ...STATUS, status: 'READY' });

    const res = await http().get('/api/v1/users/me/data-export').set(auth);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('READY');
    expect(service.getLatest).toHaveBeenCalledWith('usr_1');
  });

  it.each([
    ['POST', 409, 'EXPORT_ALREADY_RUNNING', new ExportAlreadyRunningException()],
    ['POST', 429, 'RATE_LIMIT_EXCEEDED', new ExportQuotaExceededException()],
    ['GET', 404, 'EXPORT_NOT_FOUND', new ExportNotFoundException()],
  ])('%s maps the domain error to %i %s', async (method, status, code, error) => {
    service.request.mockRejectedValue(error);
    service.getLatest.mockRejectedValue(error);

    const res = await (
      method === 'POST'
        ? http().post('/api/v1/users/me/data-export')
        : http().get('/api/v1/users/me/data-export')
    ).set(auth);

    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ success: false, error: { code } });
  });

  it.each(['post', 'get'] as const)('%s refuses a caller without a token', async (method) => {
    const res = await http()[method]('/api/v1/users/me/data-export');
    expect(res.status).toBe(401);
    expect(service.request).not.toHaveBeenCalled();
    expect(service.getLatest).not.toHaveBeenCalled();
  });
});
