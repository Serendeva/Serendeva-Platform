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
import { GarmentNotFoundException } from '../../wardrobe/exceptions/wardrobe.exceptions';
import {
  GarmentNotReadyException,
  OutfitLimitExceededException,
  OutfitNotFoundException,
} from '../exceptions/outfit.exceptions';
import { OutfitController } from '../outfit.controller';
import { OutfitService } from '../outfit.service';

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
  const outfits = { create: vi.fn(), get: vi.fn(), list: vi.fn(), remove: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OutfitController],
      providers: [
        { provide: OutfitService, useValue: outfits },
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
    ['delete', '/api/v1/outfits/o_1'],
  ] as const)('%s %s requires a bearer token', async (method, path) => {
    await http()[method](path).expect(401);
    expect(outfits.create).not.toHaveBeenCalled();
    expect(outfits.list).not.toHaveBeenCalled();
    expect(outfits.get).not.toHaveBeenCalled();
    expect(outfits.remove).not.toHaveBeenCalled();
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
    expect(Object.keys(doc.paths).sort()).toEqual(['/api/v1/outfits', '/api/v1/outfits/{id}']);
    for (const item of Object.values(doc.paths)) {
      for (const operation of Object.values(item ?? {})) {
        expect(JSON.stringify((operation as { security?: unknown }).security)).toContain('bearer');
      }
    }
  });
});
