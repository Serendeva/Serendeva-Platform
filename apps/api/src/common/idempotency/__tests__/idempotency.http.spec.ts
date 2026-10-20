import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { EMPTY, of, type Observable } from 'rxjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../../filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../guards/jwt-auth.guard';
import { TransformInterceptor } from '../../interceptors/transform.interceptor';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { Idempotent } from '../idempotent.decorator';
import { IdempotencyService } from '../idempotency.service';
import { FakeRedis } from './fake-redis';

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

const handler = vi.fn<(body: unknown) => Promise<unknown>>();

@Controller('things')
@UseGuards(JwtAuthGuard)
class ThingsController {
  @Post()
  @Idempotent()
  create(@Body() body: unknown): Promise<unknown> {
    return handler(body);
  }

  @Post('multi')
  @Idempotent()
  multi(): Observable<unknown> {
    return of({ n: 1 }, { n: 2 });
  }

  @Post('empty')
  @Idempotent()
  empty(): Observable<never> {
    handler(null).catch(() => undefined);
    return EMPTY;
  }

  @Post('accepted')
  @HttpCode(202)
  @Idempotent()
  accepted(@Body() body: unknown): Promise<unknown> {
    return handler(body);
  }
}

/** No guard, so no `req.user`: the decorator must then leave the request alone. */
@Controller('open')
class OpenController {
  @Post()
  @Idempotent()
  create(@Body() body: unknown): Promise<unknown> {
    return handler(body);
  }
}

describe('Idempotent routes (HTTP layer)', () => {
  let app: INestApplication;
  let redis: FakeRedis;
  let runs: number;
  const key = '9d2f6c1e-3b7a-4f10-8c55-0a1b2c3d4e5f';
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const post = (path: string, user = 'usr_1', idemKey: string | null = key): request.Test => {
    const req = http().post(path).set('Authorization', `Bearer ${user}`);
    return idemKey === null ? req : req.set('Idempotency-Key', idemKey);
  };

  beforeAll(async () => {
    redis = new FakeRedis();
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController, OpenController],
      providers: [
        IdempotencyService,
        { provide: CacheService, useValue: { client: redis } },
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
    redis.store.clear();
    redis.failWith = null;
    redis.hang = false;
    redis.hangGet = false;
    redis.failGetWith = null;
    redis.afterGet = null;
    redis.afterFailedClaim = null;
    runs = 0;
    handler.mockReset();
    handler.mockImplementation(async () => ({ n: ++runs }));
  });

  it('runs the handler every time when no key is sent', async () => {
    await post('/api/v1/things', 'usr_1', null).send({}).expect(201);
    await post('/api/v1/things', 'usr_1', null).send({}).expect(201);
    expect(runs).toBe(2);
  });

  it('replays the first response for a retry, handler run once, with the normal envelope', async () => {
    const first = await post('/api/v1/things').send({ a: 1 }).expect(201);
    const retry = await post('/api/v1/things').send({ a: 1 }).expect(201);
    expect(first.body).toEqual({ success: true, data: { n: 1 } });
    expect(retry.body).toEqual(first.body);
    expect(runs).toBe(1);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(first.headers['idempotent-replayed']).toBeUndefined();
  });

  it('replays under the route status, not a default one', async () => {
    await post('/api/v1/things/accepted').send({}).expect(202);
    await post('/api/v1/things/accepted').send({}).expect(202);
    expect(runs).toBe(1);
  });

  it('rejects the same key with a different body as a conflict', async () => {
    await post('/api/v1/things').send({ a: 1 }).expect(201);
    const res = await post('/api/v1/things').send({ a: 2 }).expect(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    // A different request will not become valid by waiting, so no retry hint.
    expect(res.headers['retry-after']).toBeUndefined();
    expect(runs).toBe(1);
  });

  it('rejects the same key with a different query string as a conflict', async () => {
    await post('/api/v1/things?x=1').send({ a: 1 }).expect(201);
    const res = await post('/api/v1/things?x=2').send({ a: 1 }).expect(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(runs).toBe(1);
  });

  it('rejects the same key on another endpoint as a conflict', async () => {
    await post('/api/v1/things').send({ a: 1 }).expect(201);
    const res = await post('/api/v1/things/accepted').send({ a: 1 }).expect(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('answers a retry that arrives mid-flight with IN_PROGRESS and runs the work once', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    handler.mockImplementation(async () => {
      await gate;
      return { n: ++runs };
    });

    const first = post('/api/v1/things')
      .send({})
      .then((r) => r);
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    const retry = await post('/api/v1/things').send({}).expect(409);
    expect(retry.body.error.code).toBe('IDEMPOTENCY_IN_PROGRESS');
    expect(retry.headers['retry-after']).toBe('5');

    release();
    const done = await first;
    expect(done.status).toBe(201);
    expect(handler).toHaveBeenCalledTimes(1);
    // And now that it finished, the same key replays.
    await post('/api/v1/things').send({}).expect(201);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('frees the key when the first attempt fails, so a corrected retry runs', async () => {
    handler.mockRejectedValueOnce(new BadRequestException('nope'));
    await post('/api/v1/things').send({ a: 1 }).expect(400);
    const retry = await post('/api/v1/things').send({ a: 2 }).expect(201);
    expect(retry.headers['idempotent-replayed']).toBeUndefined();
    expect(retry.body.data).toEqual({ n: 1 });
  });

  it('also frees the key after an unexpected error (500)', async () => {
    handler.mockRejectedValueOnce(new Error('boom'));
    await post('/api/v1/things').send({}).expect(500);
    await post('/api/v1/things').send({}).expect(201);
  });

  // Nest answers 500 for a handler that finishes without a value; the key must not stay locked.
  it('frees the key when the handler completes without a value', async () => {
    await post('/api/v1/things/empty').send({}).expect(500);
    const retry = await post('/api/v1/things/empty').send({});
    expect(retry.status).toBe(500);
    expect(retry.body.error.code).not.toBe('IDEMPOTENCY_IN_PROGRESS');
  });

  it('stores the value Nest sends when a handler emits several, so the replay matches', async () => {
    const first = await post('/api/v1/things/multi').send({}).expect(201);
    const retry = await post('/api/v1/things/multi').send({}).expect(201);
    expect(first.body.data).toEqual({ n: 2 });
    expect(retry.body.data).toEqual({ n: 2 });
  });

  it('rejects a malformed key before running anything', async () => {
    const res = await post('/api/v1/things', 'usr_1', 'bad key!').send({}).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(handler).not.toHaveBeenCalled();
  });

  it("never replays one user's response to another user", async () => {
    await post('/api/v1/things', 'usr_1').send({}).expect(201);
    const other = await post('/api/v1/things', 'usr_2').send({}).expect(201);
    expect(other.headers['idempotent-replayed']).toBeUndefined();
    expect(runs).toBe(2);
  });

  it('still serves the request when redis is down (fails open)', async () => {
    redis.failWith = new Error('redis down');
    const res = await post('/api/v1/things').send({}).expect(201);
    expect(res.body.data).toEqual({ n: 1 });
  });

  it('does not hang when redis never answers: gives up quickly and serves the request', async () => {
    redis.hang = true;
    const started = Date.now();
    const res = await post('/api/v1/things').send({}).expect(201);
    expect(res.body.data).toEqual({ n: 1 });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('leaves a route alone when there is no authenticated user', async () => {
    await post('/api/v1/open').send({}).expect(201);
    await post('/api/v1/open').send({}).expect(201);
    expect(runs).toBe(2);
  });
});
