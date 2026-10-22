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
import { AllExceptionsFilter } from '../../../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { IdempotencyService } from '../../../../common/idempotency/idempotency.service';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { JobAlreadyActiveException } from '../../../../common/exceptions/job-already-active.exception';
import { TransformInterceptor } from '../../../../common/interceptors/transform.interceptor';
import { StorageService } from '../../../../infrastructure/storage/storage.service';
import { OutfitNotFoundException } from '../../../outfit/exceptions/outfit.exceptions';
import { AvatarController } from '../../avatar.controller';
import { AvatarService } from '../../avatar.service';
import { TryOnService } from '../try-on.service';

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

const CACHED = {
  avatarId: 'a_1',
  outfitId: 'o_1',
  previewUrl: 'https://signed.test/p',
  sceneUrl: null,
  thumbnailUrl: null,
  cached: true,
} as const;
const QUEUED = { jobId: 'job_1', status: 'QUEUED', estimatedSeconds: 30 } as const;

describe('POST /avatar/try-on (HTTP layer)', () => {
  let app: INestApplication;
  const tryOn = { request: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const post = (body: unknown): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/avatar/try-on')
      .set(auth)
      .send(body as object);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AvatarController],
      providers: [
        { provide: TryOnService, useValue: tryOn },
        { provide: AvatarService, useValue: {} },
        { provide: StorageService, useValue: {} },
        // @Idempotent() routes resolve the interceptor here; no header is sent, so it is never called.
        { provide: IdempotencyService, useValue: {} },
        // POST /avatar is behind BodyDataConsentGuard (needs Prisma); only /avatar/try-on is called here.
        { provide: PrismaService, useValue: {} },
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

  it('requires a bearer token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/avatar/try-on')
      .send({ outfitId: 'o_1' })
      .expect(401);
    expect(tryOn.request).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing outfitId', {}],
    ['an empty outfitId', { outfitId: '' }],
    ['an unknown pose', { outfitId: 'o_1', pose: 'SITTING' }],
    ['an unknown output', { outfitId: 'o_1', output: 'VIDEO' }],
    ['unknown keys (e.g. a client-chosen avatarId)', { outfitId: 'o_1', avatarId: 'a_x' }],
  ])('400s on %s without calling the service', async (_label, body) => {
    const res = await post(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(tryOn.request).not.toHaveBeenCalled();
  });

  it('forwards the caller, defaults and a trace id to the service', async () => {
    tryOn.request.mockResolvedValue({ kind: 'queued', body: QUEUED });
    await post({ outfitId: 'o_1' }).expect(202);
    expect(tryOn.request).toHaveBeenCalledWith(
      'usr_1',
      { outfitId: 'o_1', output: 'BOTH', pose: 'FRONT_STANDING' },
      expect.any(String),
    );
  });

  it('answers 202 with the job handle when a render was queued', async () => {
    tryOn.request.mockResolvedValue({ kind: 'queued', body: QUEUED });
    const res = await post({ outfitId: 'o_1' }).expect(202);
    expect(res.body).toEqual({ success: true, data: QUEUED });
  });

  it('answers 200 with signed URLs when a fresh cached render exists', async () => {
    tryOn.request.mockResolvedValue({ kind: 'cached', body: CACHED });
    const res = await post({ outfitId: 'o_1' }).expect(200);
    expect(res.body).toEqual({ success: true, data: CACHED });
  });

  it.each([
    ['OUTFIT_NOT_FOUND', new OutfitNotFoundException(), 404],
    ['JOB_ALREADY_ACTIVE', new JobAlreadyActiveException(), 409],
  ])('passes %s through the error envelope', async (code, error, status) => {
    tryOn.request.mockRejectedValue(error);
    const res = await post({ outfitId: 'o_1' }).expect(status);
    expect(res.body).toMatchObject({ success: false, error: { code } });
  });

  it('documents the route with bearer security in OpenAPI', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('t').addBearerAuth().build(),
      ),
    );
    const op = doc.paths['/api/v1/avatar/try-on']?.post;
    expect(op).toBeDefined();
    expect(JSON.stringify(op?.security)).toContain('bearer');
    expect(Object.keys(op?.responses ?? {})).toEqual(expect.arrayContaining(['200', '202']));
  });
});
