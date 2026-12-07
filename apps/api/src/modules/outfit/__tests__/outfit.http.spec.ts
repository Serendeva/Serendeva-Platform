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
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { TransformInterceptor } from '../../../common/interceptors/transform.interceptor';
import { GarmentNotFoundException } from '../../wardrobe/exceptions/wardrobe.exceptions';
import {
  GarmentNotReadyException,
  OutfitLimitExceededException,
  OutfitNotFoundException,
  RecommendationQuotaExceededException,
} from '../exceptions/outfit.exceptions';
import { OutfitController } from '../outfit.controller';
import { OutfitService } from '../outfit.service';
import { OutfitWearService } from '../outfit-wear.service';
import { RecommendationService } from '../recommendation/recommendation.service';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { CalendarEventNotFoundException } from '../../calendar/exceptions/calendar.exceptions';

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

const OUTFIT = {
  id: 'o_1',
  name: 'Date night',
  occasion: 'PARTY',
  source: 'WARDROBE',
  matchScore: null,
  isSaved: true,
  isGenerated: false,
  previewUrl: null,
  createdAt: '2026-10-18T08:00:00.000Z',
  items: [],
};
const META = { page: 1, pageSize: 20, total: 1, totalPages: 1 };

describe('Outfit HTTP layer', () => {
  let app: INestApplication;
  const outfits = { create: vi.fn(), get: vi.fn(), list: vi.fn(), remove: vi.fn(), save: vi.fn() };
  const wears = { wear: vi.fn() };
  const suggestions = { getDaily: vi.fn(), getForEvent: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OutfitController],
      providers: [
        { provide: OutfitService, useValue: outfits },
        { provide: OutfitWearService, useValue: wears },
        { provide: RecommendationService, useValue: suggestions },
        // @Idempotent() routes resolve the interceptor here; no header is sent, so it is never called.
        { provide: IdempotencyService, useValue: {} },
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
    ['post', '/api/v1/outfits'],
    ['get', '/api/v1/outfits'],
    ['get', '/api/v1/outfits/o_1'],
    ['get', '/api/v1/outfits/suggestions/daily'],
    ['post', '/api/v1/outfits/suggestions/event'],
    ['post', '/api/v1/outfits/o_1/save'],
    ['post', '/api/v1/outfits/o_1/wear'],
    ['delete', '/api/v1/outfits/o_1'],
  ] as const)('%s %s requires a bearer token', async (method, path) => {
    await http()[method](path).expect(401);
    expect(outfits.create).not.toHaveBeenCalled();
    expect(outfits.list).not.toHaveBeenCalled();
    expect(outfits.get).not.toHaveBeenCalled();
    expect(outfits.remove).not.toHaveBeenCalled();
    expect(suggestions.getDaily).not.toHaveBeenCalled();
    expect(suggestions.getForEvent).not.toHaveBeenCalled();
    expect(outfits.save).not.toHaveBeenCalled();
    expect(wears.wear).not.toHaveBeenCalled();
  });

  describe('POST /outfits', () => {
    it('creates an outfit for the caller and answers 201', async () => {
      outfits.create.mockResolvedValue(OUTFIT);
      const res = await http()
        .post('/api/v1/outfits')
        .set(auth)
        .send({ garmentIds: ['g_1', 'g_2'], name: 'Date night' })
        .expect(201);
      expect(res.body).toEqual({ success: true, data: OUTFIT });
      expect(outfits.create).toHaveBeenCalledWith('usr_1', {
        garmentIds: ['g_1', 'g_2'],
        name: 'Date night',
      });
    });

    it.each([
      ['an empty garment list', { garmentIds: [] }],
      ['a missing garment list', {}],
      ['duplicate garment ids', { garmentIds: ['g_1', 'g_1'] }],
      ['too many garments', { garmentIds: Array.from({ length: 13 }, (_, i) => `g_${i}`) }],
      ['a client-chosen owner', { garmentIds: ['g_1'], userId: 'usr_2' }],
      ['a client-chosen source', { garmentIds: ['g_1'], source: 'VENDOR' }],
    ])('400s on %s without calling the service', async (_label, body) => {
      const res = await http().post('/api/v1/outfits').set(auth).send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(outfits.create).not.toHaveBeenCalled();
    });

    it.each([
      ['GARMENT_NOT_FOUND', new GarmentNotFoundException(), 404],
      ['GARMENT_NOT_READY', new GarmentNotReadyException(), 409],
      ['OUTFIT_LIMIT_EXCEEDED', new OutfitLimitExceededException(), 400],
    ])('passes %s through the error envelope', async (code, error, status) => {
      outfits.create.mockRejectedValue(error);
      const res = await http()
        .post('/api/v1/outfits')
        .set(auth)
        .send({ garmentIds: ['g_1'] })
        .expect(status);
      expect(res.body).toMatchObject({ success: false, error: { code } });
    });
  });

  describe('GET /outfits', () => {
    it('returns the paginated envelope for the caller', async () => {
      outfits.list.mockResolvedValue({ items: [OUTFIT], meta: META });
      const res = await http().get('/api/v1/outfits').set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: [OUTFIT], meta: { pagination: META } });
      expect(outfits.list).toHaveBeenCalledWith('usr_1', { page: 1, pageSize: 20 });
    });

    it('forwards filters with isSaved=false parsed as a real false', async () => {
      outfits.list.mockResolvedValue({ items: [], meta: { ...META, total: 0 } });
      await http().get('/api/v1/outfits?occasion=WORK&isSaved=false&page=2').set(auth).expect(200);
      expect(outfits.list).toHaveBeenCalledWith('usr_1', {
        occasion: 'WORK',
        isSaved: false,
        page: 2,
        pageSize: 20,
      });
    });

    it.each([['pageSize=101'], ['occasion=PICNIC'], ['isSaved=maybe'], ['userId=usr_2']])(
      '400s on ?%s',
      async (qs) => {
        await http().get(`/api/v1/outfits?${qs}`).set(auth).expect(400);
        expect(outfits.list).not.toHaveBeenCalled();
      },
    );
  });

  describe('GET /outfits/:id and DELETE', () => {
    it('returns one outfit', async () => {
      outfits.get.mockResolvedValue(OUTFIT);
      const res = await http().get('/api/v1/outfits/o_1').set(auth).expect(200);
      expect(res.body.data).toEqual(OUTFIT);
      expect(outfits.get).toHaveBeenCalledWith('usr_1', 'o_1');
    });

    it('answers OUTFIT_NOT_FOUND through the envelope', async () => {
      outfits.get.mockRejectedValue(new OutfitNotFoundException());
      const res = await http().get('/api/v1/outfits/x').set(auth).expect(404);
      expect(res.body).toMatchObject({ success: false, error: { code: 'OUTFIT_NOT_FOUND' } });
    });

    it('deletes with 204 and an empty body', async () => {
      outfits.remove.mockResolvedValue(undefined);
      const res = await http().delete('/api/v1/outfits/o_1').set(auth).expect(204);
      expect(res.text).toBe('');
      expect(outfits.remove).toHaveBeenCalledWith('usr_1', 'o_1');
    });
  });

  it('documents the routes with bearer security in OpenAPI', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('t').addBearerAuth().build(),
      ),
    );
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/api/v1/outfits',
      '/api/v1/outfits/suggestions/daily',
      '/api/v1/outfits/suggestions/event',
      '/api/v1/outfits/{id}',
      '/api/v1/outfits/{id}/save',
      '/api/v1/outfits/{id}/wear',
    ]);
    for (const item of Object.values(doc.paths)) {
      for (const operation of Object.values(item ?? {})) {
        expect(JSON.stringify((operation as { security?: unknown }).security)).toContain('bearer');
      }
    }
  });

  describe('GET /outfits/suggestions/daily', () => {
    const daily = '/api/v1/outfits/suggestions/daily';

    it('answers 200 with the outfits when a finished run exists', async () => {
      suggestions.getDaily.mockResolvedValueOnce({ kind: 'ready', outfits: [OUTFIT] });
      const res = await http().get(daily).set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: [OUTFIT] });
      expect(suggestions.getDaily).toHaveBeenCalledWith(
        'usr_1',
        { refresh: false },
        expect.any(String),
      );
    });

    it('answers 202 with the job id when a run was started or is in flight', async () => {
      suggestions.getDaily.mockResolvedValueOnce({ kind: 'queued', jobId: 'job_9' });
      const res = await http().get(daily).set(auth).expect(202);
      expect(res.body).toEqual({ success: true, data: { jobId: 'job_9' } });
    });

    it('passes ?refresh=true through as a boolean', async () => {
      suggestions.getDaily.mockResolvedValueOnce({ kind: 'ready', outfits: [] });
      await http().get(`${daily}?refresh=true`).set(auth).expect(200);
      expect(suggestions.getDaily).toHaveBeenCalledWith(
        'usr_1',
        { refresh: true },
        expect.any(String),
      );
    });

    it('rejects unknown query parameters and a non-boolean refresh with 400', async () => {
      await http().get(`${daily}?bogus=1`).set(auth).expect(400);
      await http().get(`${daily}?refresh=maybe`).set(auth).expect(400);
      expect(suggestions.getDaily).not.toHaveBeenCalled();
    });

    it('is not captured by the :id route', async () => {
      suggestions.getDaily.mockResolvedValueOnce({ kind: 'ready', outfits: [] });
      await http().get(daily).set(auth).expect(200);
      expect(outfits.get).not.toHaveBeenCalled();
    });

    it("answers 429 RATE_LIMIT_EXCEEDED when the day's runs are spent", async () => {
      suggestions.getDaily.mockRejectedValueOnce(new RecommendationQuotaExceededException());
      const res = await http().get(daily).set(auth).expect(429);
      expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('POST /outfits/suggestions/event', () => {
    const event = '/api/v1/outfits/suggestions/event';

    it('answers 200 with the outfits when a finished run exists for the event', async () => {
      suggestions.getForEvent.mockResolvedValueOnce({ kind: 'ready', outfits: [OUTFIT] });
      const res = await http().post(event).set(auth).send({ calendarEventId: 'evt_1' }).expect(200);
      expect(res.body).toEqual({ success: true, data: [OUTFIT] });
      expect(suggestions.getForEvent).toHaveBeenCalledWith(
        'usr_1',
        'evt_1',
        { refresh: false },
        expect.any(String),
      );
    });

    it('answers 202 with the job id when a run was started or is in flight', async () => {
      suggestions.getForEvent.mockResolvedValueOnce({ kind: 'queued', jobId: 'job_9' });
      const res = await http().post(event).set(auth).send({ calendarEventId: 'evt_1' }).expect(202);
      expect(res.body).toEqual({ success: true, data: { jobId: 'job_9' } });
    });

    it('passes refresh through as a boolean', async () => {
      suggestions.getForEvent.mockResolvedValueOnce({ kind: 'ready', outfits: [] });
      await http()
        .post(event)
        .set(auth)
        .send({ calendarEventId: 'evt_1', refresh: true })
        .expect(200);
      expect(suggestions.getForEvent).toHaveBeenCalledWith(
        'usr_1',
        'evt_1',
        { refresh: true },
        expect.any(String),
      );
    });

    it.each([
      ['no body', {}],
      ['a blank event id', { calendarEventId: '  ' }],
      ['a refresh that is not a boolean', { calendarEventId: 'evt_1', refresh: 'yes' }],
      ['a field it does not know', { calendarEventId: 'evt_1', userId: 'usr_2' }],
    ])('rejects %s with 400', async (_what, body) => {
      await http().post(event).set(auth).send(body).expect(400);
      expect(suggestions.getForEvent).not.toHaveBeenCalled();
    });

    it.each([
      ['CALENDAR_EVENT_NOT_FOUND', new CalendarEventNotFoundException(), 404],
      ['JOB_ALREADY_ACTIVE', new JobAlreadyActiveException(), 409],
      ['RATE_LIMIT_EXCEEDED', new RecommendationQuotaExceededException(), 429],
    ])('answers %s from the service as %i', async (code, error, status) => {
      suggestions.getForEvent.mockRejectedValueOnce(error);
      const res = await http()
        .post(event)
        .set(auth)
        .send({ calendarEventId: 'evt_1' })
        .expect(status);
      expect(res.body.error.code).toBe(code);
    });

    it('is not captured by the :id routes', async () => {
      suggestions.getForEvent.mockResolvedValueOnce({ kind: 'ready', outfits: [] });
      await http().post(event).set(auth).send({ calendarEventId: 'evt_1' }).expect(200);
      expect(outfits.get).not.toHaveBeenCalled();
      expect(outfits.save).not.toHaveBeenCalled();
    });
  });

  describe('POST /outfits/:id/save', () => {
    it('returns the saved outfit with 200', async () => {
      outfits.save.mockResolvedValueOnce({ ...OUTFIT, isSaved: true });
      const res = await http().post('/api/v1/outfits/o_1/save').set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: { ...OUTFIT, isSaved: true } });
      expect(outfits.save).toHaveBeenCalledWith('usr_1', 'o_1');
    });

    it("404s OUTFIT_NOT_FOUND for an outfit that is not the caller's", async () => {
      outfits.save.mockRejectedValueOnce(new OutfitNotFoundException());
      const res = await http().post('/api/v1/outfits/o_x/save').set(auth).expect(404);
      expect(res.body.error.code).toBe('OUTFIT_NOT_FOUND');
    });
  });

  describe('POST /outfits/:id/wear', () => {
    const entry = {
      id: 'h_1',
      outfitId: 'o_1',
      wornAt: '2026-10-20T15:30:00.000Z',
      rating: 4,
      notes: null,
    };

    it('answers 201 with the new history entry', async () => {
      wears.wear.mockResolvedValueOnce({ created: true, entry });
      const res = await http()
        .post('/api/v1/outfits/o_1/wear')
        .set(auth)
        .send({ rating: 4 })
        .expect(201);
      expect(res.body).toEqual({ success: true, data: entry });
      expect(wears.wear).toHaveBeenCalledWith('usr_1', 'o_1', { rating: 4 });
    });

    it('answers 200 with the existing entry when the outfit was already worn today', async () => {
      wears.wear.mockResolvedValueOnce({ created: false, entry });
      const res = await http().post('/api/v1/outfits/o_1/wear').set(auth).expect(200);
      expect(res.body.data).toEqual(entry);
    });

    it('accepts no body at all', async () => {
      wears.wear.mockResolvedValueOnce({ created: true, entry });
      await http().post('/api/v1/outfits/o_1/wear').set(auth).expect(201);
      expect(wears.wear).toHaveBeenCalledWith('usr_1', 'o_1', {});
    });

    it.each([{ rating: 6 }, { rating: 2.5 }, { notes: 'x'.repeat(501) }, { wornAt: '2020-01-01' }])(
      'rejects %j with 400 and records nothing',
      async (body) => {
        await http().post('/api/v1/outfits/o_1/wear').set(auth).send(body).expect(400);
        expect(wears.wear).not.toHaveBeenCalled();
      },
    );

    it("404s OUTFIT_NOT_FOUND for an outfit that is not the caller's", async () => {
      wears.wear.mockRejectedValueOnce(new OutfitNotFoundException());
      const res = await http().post('/api/v1/outfits/o_x/wear').set(auth).expect(404);
      expect(res.body.error.code).toBe('OUTFIT_NOT_FOUND');
    });
  });
});
