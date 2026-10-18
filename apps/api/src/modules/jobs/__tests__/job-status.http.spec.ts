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
import { JobNotFoundException } from '../exceptions/jobs.exceptions';
import { JobStatusController } from '../job-status.controller';
import { JobsService } from '../jobs.service';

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

const JOB = {
  id: 'job_1',
  type: 'garment:process',
  status: 'COMPLETED',
  progress: 100,
  entityId: 'gar_1',
  entityType: 'garment',
  result: { garmentId: 'gar_1', category: 'TOP', primaryColor: '#4A90D9' },
  error: null,
  queuedAt: '2026-10-18T08:00:00.000Z',
  startedAt: '2026-10-18T08:00:05.000Z',
  completedAt: '2026-10-18T08:00:20.000Z',
};
const META = { page: 1, pageSize: 20, total: 1, totalPages: 1 };

describe('Job status HTTP layer', () => {
  let app: INestApplication;
  const jobs = { get: vi.fn(), list: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [JobStatusController],
      providers: [
        { provide: JobsService, useValue: jobs },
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
    vi.clearAllMocks();
  });

  it.each([
    ['get', '/api/v1/jobs'],
    ['get', '/api/v1/jobs/job_1'],
  ] as const)('%s %s requires a bearer token', async (method, path) => {
    await http()[method](path).expect(401);
    expect(jobs.list).not.toHaveBeenCalled();
    expect(jobs.get).not.toHaveBeenCalled();
  });

  describe('GET /jobs', () => {
    it('returns the paginated envelope for the caller', async () => {
      jobs.list.mockResolvedValue({ items: [JOB], meta: META });
      const res = await http().get('/api/v1/jobs').set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: [JOB], meta: { pagination: META } });
      expect(jobs.list).toHaveBeenCalledWith('usr_1', { page: 1, pageSize: 20 });
    });

    it('forwards status, type and coerced pagination', async () => {
      jobs.list.mockResolvedValue({ items: [], meta: { ...META, total: 0 } });
      await http()
        .get('/api/v1/jobs?status=active&type=avatar:render-try-on&page=2&pageSize=50')
        .set(auth)
        .expect(200);
      expect(jobs.list).toHaveBeenCalledWith('usr_1', {
        status: 'active',
        type: 'avatar:render-try-on',
        page: 2,
        pageSize: 50,
      });
    });

    it.each([
      ['pageSize above the cap', 'pageSize=500'],
      ['page zero', 'page=0'],
      ['an unknown status', 'status=DONE'],
      ['an unknown type', 'type=garment:explode'],
      ['a client-supplied userId', 'userId=usr_2'],
    ])('400s on %s without querying', async (_label, qs) => {
      const res = await http().get(`/api/v1/jobs?${qs}`).set(auth).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(jobs.list).not.toHaveBeenCalled();
    });
  });

  describe('GET /jobs/:jobId', () => {
    it('returns the job for the caller', async () => {
      jobs.get.mockResolvedValue(JOB);
      const res = await http().get('/api/v1/jobs/job_1').set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: JOB });
      expect(jobs.get).toHaveBeenCalledWith('usr_1', 'job_1');
    });

    it('answers JOB_NOT_FOUND through the error envelope', async () => {
      jobs.get.mockRejectedValue(new JobNotFoundException());
      const res = await http().get('/api/v1/jobs/other').set(auth).expect(404);
      expect(res.body).toMatchObject({ success: false, error: { code: 'JOB_NOT_FOUND' } });
    });
  });

  it('documents both routes with bearer security in OpenAPI', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('t').addBearerAuth().build(),
      ),
    );
    expect(Object.keys(doc.paths).sort()).toEqual(['/api/v1/jobs', '/api/v1/jobs/{jobId}']);
    for (const item of Object.values(doc.paths)) {
      expect(JSON.stringify(item?.get?.security)).toContain('bearer');
    }
  });
});
