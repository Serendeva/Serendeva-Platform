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
import { BodyMetricsController } from '../body-metrics.controller';
import { BodyMetricsService } from '../body-metrics.service';
import { ReauthenticationFailedException } from '../../auth/exceptions/auth.exceptions';
import { AccountDeletionService } from '../account-deletion.service';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { BodyDetectService } from '../body-detect/body-detect.service';
import { ConsentRequiredException, EmailNotVerifiedException } from '../exceptions/user.exceptions';
import { BodyDataConsentGuard } from '../guards/body-data-consent.guard';
import { EmailVerifiedGuard } from '../guards/email-verified.guard';
import { PreferencesController } from '../preferences.controller';
import { PreferencesService } from '../preferences.service';
import { UserController } from '../user.controller';
import { UserService } from '../user.service';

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

const state = { consent: true, verified: true };
class FakeConsentGuard implements CanActivate {
  canActivate(): boolean {
    if (!state.consent) throw new ConsentRequiredException();
    return true;
  }
}
class FakeVerifiedGuard implements CanActivate {
  canActivate(): boolean {
    if (!state.verified) throw new EmailNotVerifiedException();
    return true;
  }
}

const PROFILE = {
  id: 'usr_1',
  email: 'a@b.test',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
  hasPassword: true,
  skinTone: null,
  bodyDataConsent: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const METRICS = {
  id: 'bm_1',
  height: 175,
  weight: null,
  chest: null,
  waist: 80,
  hips: null,
  shoulderWidth: null,
  armLength: null,
  inseam: null,
  neckCirc: null,
  footLength: null,
  footWidth: null,
  source: 'manual',
  confidence: null,
  updatedAt: '2026-03-03T00:00:00.000Z',
};

describe('User HTTP layer', () => {
  let app: INestApplication;
  const users = { getProfile: vi.fn(), updateProfile: vi.fn(), setBodyDataConsent: vi.fn() };
  const bodyMetrics = { upsert: vi.fn(), get: vi.fn(), remove: vi.fn() };
  const bodyDetect = { detect: vi.fn() };
  const preferences = { get: vi.fn(), update: vi.fn() };
  const deletion = { request: vi.fn() };
  const auth = { Authorization: 'Bearer usr_1' };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [UserController, BodyMetricsController, PreferencesController],
      providers: [
        { provide: UserService, useValue: users },
        { provide: BodyMetricsService, useValue: bodyMetrics },
        { provide: BodyDetectService, useValue: bodyDetect },
        // @Idempotent() routes resolve the interceptor here; no header is sent, so it is never called.
        { provide: IdempotencyService, useValue: {} },
        { provide: PreferencesService, useValue: preferences },
        { provide: AccountDeletionService, useValue: deletion },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwtGuard)
      .overrideGuard(BodyDataConsentGuard)
      .useClass(FakeConsentGuard)
      .overrideGuard(EmailVerifiedGuard)
      .useClass(FakeVerifiedGuard)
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
    state.consent = true;
    state.verified = true;
  });

  it('documents every user route in OpenAPI', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('test').addBearerAuth().build(),
      ),
    );
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/api/v1/users/me',
      '/api/v1/users/me/body-metrics',
      '/api/v1/users/me/body-metrics/detect',
      '/api/v1/users/me/consents/body-data',
      '/api/v1/users/me/preferences',
    ]);
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const operation of Object.values(item ?? {})) {
        expect(JSON.stringify((operation as { security?: unknown }).security), path).toContain(
          'bearer',
        );
      }
    }
  });

  it.each([
    ['get', '/api/v1/users/me'],
    ['patch', '/api/v1/users/me'],
    ['delete', '/api/v1/users/me'],
    ['put', '/api/v1/users/me/consents/body-data'],
    ['put', '/api/v1/users/me/body-metrics'],
    ['get', '/api/v1/users/me/body-metrics'],
    ['delete', '/api/v1/users/me/body-metrics'],
    ['post', '/api/v1/users/me/body-metrics/detect'],
    ['get', '/api/v1/users/me/preferences'],
    ['put', '/api/v1/users/me/preferences'],
  ] as const)('%s %s requires a bearer token', async (method, path) => {
    await http()[method](path).expect(401);
    expect(users.getProfile).not.toHaveBeenCalled();
    expect(bodyMetrics.upsert).not.toHaveBeenCalled();
    expect(bodyDetect.detect).not.toHaveBeenCalled();
    expect(preferences.get).not.toHaveBeenCalled();
    expect(preferences.update).not.toHaveBeenCalled();
  });

  it('GET /users/me returns the profile with no body-metric keys', async () => {
    users.getProfile.mockResolvedValue(PROFILE);
    const res = await http().get('/api/v1/users/me').set(auth).expect(200);
    expect(res.body.data).toEqual(PROFILE);
    for (const key of ['height', 'weight', 'waist', 'hips', 'chest', 'bodyMetrics']) {
      expect(res.body.data).not.toHaveProperty(key);
    }
    expect(users.getProfile).toHaveBeenCalledWith('usr_1');
  });

  it('PATCH /users/me strips role/email/isVerified before they reach the service', async () => {
    users.updateProfile.mockResolvedValue(PROFILE);
    await http()
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ firstName: 'Grace', role: 'ADMIN', email: 'x@y.test', isVerified: false })
      .expect(200);
    expect(users.updateProfile).toHaveBeenCalledWith('usr_1', { firstName: 'Grace' });
  });

  it('PUT /users/me/consents/body-data rejects a non-boolean', async () => {
    await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(auth)
      .send({ granted: 'yes' })
      .expect(400);
    expect(users.setBodyDataConsent).not.toHaveBeenCalled();
  });

  it('PUT /users/me/consents/body-data returns 200 with the consent state', async () => {
    users.setBodyDataConsent.mockResolvedValue({ bodyDataConsent: true, grantedAt: 'x' });
    const res = await http()
      .put('/api/v1/users/me/consents/body-data')
      .set(auth)
      .send({ granted: true })
      .expect(200);
    expect(res.body.data).toEqual({ bodyDataConsent: true, grantedAt: 'x' });
    expect(users.setBodyDataConsent).toHaveBeenCalledWith('usr_1', true);
  });

  describe('POST /users/me/body-metrics/detect', () => {
    const URL = '/api/v1/users/me/body-metrics/detect';
    const photo = Buffer.from('not-inspected-here');
    const send = (fields: Record<string, string> = { referenceObject: 'A4_PAPER' }) => {
      let req = http().post(URL).set(auth);
      for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
      return req.attach('frontPhoto', photo, 'front.jpg').attach('sidePhoto', photo, 'side.jpg');
    };

    it('403s with CONSENT_REQUIRED before anything is processed', async () => {
      state.consent = false;
      const res = await send().expect(403);
      expect(res.body.error.code).toBe('CONSENT_REQUIRED');
      expect(bodyDetect.detect).not.toHaveBeenCalled();
    });

    it('403s with EMAIL_NOT_VERIFIED before anything is processed', async () => {
      state.verified = false;
      const res = await send().expect(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(bodyDetect.detect).not.toHaveBeenCalled();
    });

    it.each([
      ['a missing reference object', {}],
      ['an unknown reference object', { referenceObject: 'COIN' }],
      // the worker contract allows NONE, but this route needs a scale reference
      ['NONE as the reference object', { referenceObject: 'NONE' }],
      ['an unknown text field', { referenceObject: 'A4_PAPER', userId: 'usr_2' }],
    ])('400s on %s and starts nothing', async (_label, fields) => {
      await send(fields).expect(400);
      expect(bodyDetect.detect).not.toHaveBeenCalled();
    });

    it('202s, hands the photos and reference object to the service for the caller', async () => {
      bodyDetect.detect.mockResolvedValue({
        jobId: 'job_1',
        status: 'QUEUED',
        estimatedSeconds: 20,
      });
      const res = await send({ referenceObject: 'CREDIT_CARD' }).expect(202);
      expect(res.body.data).toEqual({ jobId: 'job_1', status: 'QUEUED', estimatedSeconds: 20 });
      const [userId, photos, input, traceId] = bodyDetect.detect.mock.calls[0] ?? [];
      expect(userId).toBe('usr_1');
      expect(photos.frontPhoto?.originalname).toBe('front.jpg');
      expect(photos.sidePhoto?.originalname).toBe('side.jpg');
      expect(input).toEqual({ referenceObject: 'CREDIT_CARD' });
      expect(typeof traceId).toBe('string');
    });

    it('passes a missing photo on to the service, which refuses it', async () => {
      bodyDetect.detect.mockResolvedValue({
        jobId: 'job_1',
        status: 'QUEUED',
        estimatedSeconds: 20,
      });
      await http()
        .post(URL)
        .set(auth)
        .field('referenceObject', 'A4_PAPER')
        .attach('frontPhoto', photo, 'front.jpg')
        .expect(202);
      expect(bodyDetect.detect.mock.calls[0]?.[1].sidePhoto).toBeUndefined();
    });
  });

  describe('PUT /users/me/body-metrics', () => {
    it.each([
      ['an empty body', {}],
      ['a negative value', { height: -1 }],
      ['a numeric string', { height: '175' }],
      ['a client-supplied source', { height: 175, source: 'scan' }],
    ])('400s on %s and persists nothing', async (_label, body) => {
      await http().put('/api/v1/users/me/body-metrics').set(auth).send(body).expect(400);
      expect(bodyMetrics.upsert).not.toHaveBeenCalled();
    });

    it('403s with CONSENT_REQUIRED when consent is missing', async () => {
      state.consent = false;
      const res = await http()
        .put('/api/v1/users/me/body-metrics')
        .set(auth)
        .send({ height: 175 })
        .expect(403);
      expect(res.body.error.code).toBe('CONSENT_REQUIRED');
      expect(bodyMetrics.upsert).not.toHaveBeenCalled();
    });

    it('200s and delegates to the service for the caller', async () => {
      bodyMetrics.upsert.mockResolvedValue(METRICS);
      const res = await http()
        .put('/api/v1/users/me/body-metrics')
        .set(auth)
        .send({ height: 175, waist: 80 })
        .expect(200);
      expect(res.body.data).toEqual(METRICS);
      expect(bodyMetrics.upsert).toHaveBeenCalledWith('usr_1', { height: 175, waist: 80 });
    });
  });

  it('GET /users/me/body-metrics works without consent', async () => {
    state.consent = false;
    bodyMetrics.get.mockResolvedValue(METRICS);
    const res = await http().get('/api/v1/users/me/body-metrics').set(auth).expect(200);
    expect(res.body.data).toEqual(METRICS);
  });

  it('DELETE /users/me/body-metrics returns 204 with an empty body, without consent', async () => {
    state.consent = false;
    bodyMetrics.remove.mockResolvedValue(undefined);
    const res = await http().delete('/api/v1/users/me/body-metrics').set(auth).expect(204);
    expect(res.text).toBe('');
    expect(bodyMetrics.remove).toHaveBeenCalledWith('usr_1');
  });

  describe('/users/me/preferences', () => {
    const STORED = {
      preferredStyles: ['SMART_CASUAL'],
      dislikedColors: ['#FF0000'],
      updatedAt: '2026-10-23T08:00:00.000Z',
    };

    it('GET delegates to the service for the caller, in the standard envelope', async () => {
      preferences.get.mockResolvedValue(STORED);
      const res = await http().get('/api/v1/users/me/preferences').set(auth).expect(200);
      expect(res.body).toEqual({ success: true, data: STORED });
      expect(preferences.get).toHaveBeenCalledWith('usr_1');
    });

    it('PUT answers 200, hands the service the normalised lists for the caller', async () => {
      preferences.update.mockResolvedValue(STORED);
      const res = await http()
        .put('/api/v1/users/me/preferences')
        .set(auth)
        .send({ preferredStyles: ['SMART_CASUAL'], dislikedColors: ['#ff0000'] })
        .expect(200);
      expect(res.body.data).toEqual(STORED);
      expect(preferences.update).toHaveBeenCalledWith('usr_1', {
        preferredStyles: ['SMART_CASUAL'],
        dislikedColors: ['#FF0000'],
      });
    });

    it('rate-limits PUT to 20 per minute', () => {
      const handler = PreferencesController.prototype.update;
      expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(20);
      expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60_000);
    });

    it.each([
      ['an empty body', {}],
      ['no body keys that set a list', { preferredStyles: undefined }],
      ['an unknown key', { preferredStyles: ['CASUAL'], favoriteBrands: ['x'] }],
      ['a style that does not exist', { preferredStyles: ['GOTH'] }],
      ['duplicate styles', { preferredStyles: ['CASUAL', 'CASUAL'] }],
      ['too many styles', { preferredStyles: Array(9).fill('CASUAL') }],
      ['a colour that is not #RRGGBB', { dislikedColors: ['red'] }],
      [
        'too many colours',
        { dislikedColors: Array.from({ length: 13 }, (_, i) => `#00000${i.toString(16)}`) },
      ],
      ['a list that is not a list', { preferredStyles: 'CASUAL' }],
    ])('PUT answers 400 VALIDATION_ERROR on %s and stores nothing', async (_label, body) => {
      const res = await http().put('/api/v1/users/me/preferences').set(auth).send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(preferences.update).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /users/me', () => {
    const PENDING = {
      status: 'PENDING_DELETION',
      requestedAt: '2026-10-21T10:00:00.000Z',
      purgeAt: '2026-11-20T10:00:00.000Z',
    };

    it('answers 202 with when the data will be purged', async () => {
      deletion.request.mockResolvedValue(PENDING);
      const res = await http()
        .delete('/api/v1/users/me')
        .set(auth)
        .send({ password: 'hunter2hunter2' })
        .expect(202);
      expect(res.body.data).toEqual(PENDING);
      expect(deletion.request).toHaveBeenCalledWith('usr_1', { password: 'hunter2hunter2' });
    });

    it('rejects a request that proves nothing, before any work is done', async () => {
      const res = await http().delete('/api/v1/users/me').set(auth).send({}).expect(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(deletion.request).not.toHaveBeenCalled();
    });

    it('answers 400, not 500, when the request has no body at all', async () => {
      const res = await http().delete('/api/v1/users/me').set(auth).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(deletion.request).not.toHaveBeenCalled();
    });

    it('refuses unknown keys', async () => {
      await http()
        .delete('/api/v1/users/me')
        .set(auth)
        .send({ password: 'x', userId: 'someone-else' })
        .expect(400);
      expect(deletion.request).not.toHaveBeenCalled();
    });

    it('answers 403 REAUTH_FAILED (not 401, which would log the app out) for a wrong password', async () => {
      deletion.request.mockRejectedValue(new ReauthenticationFailedException());
      const res = await http()
        .delete('/api/v1/users/me')
        .set(auth)
        .send({ password: 'wrong' })
        .expect(403);
      expect(res.body.error.code).toBe('REAUTH_FAILED');
    });
  });
});
