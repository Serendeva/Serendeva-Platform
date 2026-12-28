import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import type { INestApplication, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoveryService } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { RefreshCsrfGuard } from '../src/modules/auth/guards/refresh-csrf.guard';
import { VendorApiKeyGuard } from '../src/modules/analytics/guards/vendor-api-key.guard';
import { InternalCallbackGuard } from '../src/modules/jobs/guards/internal-callback.guard';

/**
 * The route inventory (SECURITY.md §3, §5): every HTTP route the running app serves is either behind
 * the JWT guard or in the reviewed allow-list below, with the reason it is public. There is no global
 * JWT guard (each controller opts in), so a new controller that forgets `@UseGuards(JwtAuthGuard)` is
 * silently public: this test is the net. Adding a public route means adding it here, in review.
 */
type Guard = Type<unknown>;

interface PublicRoute {
  readonly reason: string;
  /** The guard that stands in for the JWT guard, asserted to be on the route. */
  readonly guard?: Guard;
  /** Why the route keeps the global 100/min default instead of an explicit @Throttle. */
  readonly defaultThrottle?: string;
}

const PUBLIC_ROUTES: Readonly<Record<string, PublicRoute>> = {
  'GET /health': { reason: 'liveness probe', defaultThrottle: 'probe; carries no data' },
  'GET /health/ready': { reason: 'readiness probe', defaultThrottle: 'probe; carries no data' },
  'POST /auth/register': { reason: 'creates an account' },
  'POST /auth/login': { reason: 'proves a password' },
  'POST /auth/google': { reason: 'proves a Google ID token' },
  'POST /auth/refresh': {
    reason: 'proves a refresh token (body or cookie)',
    guard: RefreshCsrfGuard,
    defaultThrottle: 'a 256-bit opaque token is the credential; replay revokes the family',
  },
  'POST /auth/logout': {
    reason: 'revokes the presented refresh token',
    guard: RefreshCsrfGuard,
    defaultThrottle: 'a 256-bit opaque token is the credential',
  },
  'POST /auth/verify-email': { reason: 'proves the emailed token' },
  'POST /auth/forgot-password': { reason: 'sends a reset mail; always 200' },
  'POST /auth/reset-password': { reason: 'proves the emailed token' },
  'GET /calendar/sync/google/callback': {
    reason: "Google's redirect in the user's browser; authenticated by the signed `state`",
  },
  'POST /internal/jobs/:jobId/callback': {
    reason: 'worker result callback, authenticated by the HMAC signature',
    guard: InternalCallbackGuard,
    defaultThrottle: 'service-to-service; the signature is the credential',
  },
  'GET /vendor-api/analytics': {
    reason: "a vendor's own server, authenticated by its API key",
    guard: VendorApiKeyGuard,
  },
};

/**
 * Authenticated routes that deliberately keep the global default of 100/min (no explicit @Throttle).
 * Reads and cheap, idempotent, owner-scoped writes; anything that is expensive, sends mail, or
 * enqueues work has its own limit. A new mutating route has to be added here, or given a limit.
 */
const DEFAULT_THROTTLE_OK: ReadonlySet<string> = new Set([
  'GET /users/me',
  'GET /users/me/body-metrics',
  'GET /users/me/preferences',
  'GET /users/me/data-export',
  'GET /vendors/me/catalog',
  'GET /vendors/me/catalog/:id',
  'GET /wardrobe/garments',
  'GET /wardrobe/garments/:id',
  'PATCH /wardrobe/garments/:id',
  'DELETE /wardrobe/garments/:id',
  'GET /wardrobe/garments/:id/3d',
  'GET /wardrobe/stats',
  'GET /avatar',
  'DELETE /avatar',
  'GET /outfits',
  'GET /outfits/:id',
  'GET /jobs',
  'GET /jobs/:jobId',
  'GET /schedule',
  'GET /vendors/me',
  'GET /calendar/events',
  'POST /calendar/events',
  'GET /calendar/events/:id',
  'PATCH /calendar/events/:id',
  'DELETE /calendar/events/:id',
  'GET /calendar/events/:id/outfits',
  'GET /calendar/sync/google',
  'DELETE /calendar/sync/google',
]);

interface DiscoveredRoute {
  readonly key: string;
  readonly method: string;
  readonly path: string;
  readonly guards: ReadonlySet<Guard>;
  readonly hasRoles: boolean;
  readonly skipsThrottle: boolean;
  readonly hasOwnThrottle: boolean;
}

const METHOD_NAMES: Readonly<Record<number, string>> = {
  [RequestMethod.GET]: 'GET',
  [RequestMethod.POST]: 'POST',
  [RequestMethod.PUT]: 'PUT',
  [RequestMethod.PATCH]: 'PATCH',
  [RequestMethod.DELETE]: 'DELETE',
  [RequestMethod.ALL]: 'ALL',
  [RequestMethod.OPTIONS]: 'OPTIONS',
  [RequestMethod.HEAD]: 'HEAD',
};

const asArray = <T>(value: T | readonly T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? [...value] : [value as T];

const joinPath = (...parts: string[]): string =>
  `/${parts.join('/')}`.replace(/\/+/g, '/').replace(/\/$/, '') || '/';

function discoverRoutes(app: INestApplication): DiscoveredRoute[] {
  const routes: DiscoveredRoute[] = [];
  for (const wrapper of app.get(DiscoveryService).getControllers()) {
    const controller = wrapper.metatype;
    if (!controller || typeof controller !== 'function') continue;
    const proto = controller.prototype as Record<string, unknown>;
    const classPaths = asArray<string>(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
    const classGuards = asArray<Guard>(Reflect.getMetadata(GUARDS_METADATA, controller));
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (typeof handler !== 'function') continue;
      const methodId = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
      if (methodId === undefined) continue;
      const handlerGuards = asArray<Guard>(Reflect.getMetadata(GUARDS_METADATA, handler));
      for (const classPath of classPaths) {
        for (const methodPath of asArray<string>(Reflect.getMetadata(PATH_METADATA, handler))) {
          const method = METHOD_NAMES[methodId] ?? String(methodId);
          const path = joinPath(classPath, methodPath);
          routes.push({
            key: `${method} ${path}`,
            method,
            path,
            guards: new Set([...classGuards, ...handlerGuards]),
            hasRoles:
              Reflect.getMetadata(ROLES_KEY, handler) !== undefined ||
              Reflect.getMetadata(ROLES_KEY, controller) !== undefined,
            skipsThrottle:
              Reflect.getMetadata('THROTTLER:SKIPdefault', handler) === true ||
              Reflect.getMetadata('THROTTLER:SKIPdefault', controller) === true,
            hasOwnThrottle: Reflect.getMetadata('THROTTLER:LIMITdefault', handler) !== undefined,
          });
        }
      }
    }
  }
  return routes.sort((a, b) => a.key.localeCompare(b.key));
}

/** Where the route is served: only the probes and the internal callback live outside `/api/v1`. */
const servedAt = (path: string): string =>
  path === '/health' || path === '/health/ready' || path.startsWith('/internal/jobs/')
    ? path
    : `/api/v1${path}`;

const documentedRoutes = (): string[] =>
  [
    ...readFileSync(join(__dirname, '..', '..', '..', 'docs', 'API_REFERENCE.md'), 'utf8').matchAll(
      /^### `([A-Z]+) (\/[^`\s]*)`/gm,
    ),
  ].map((m) => `${m[1]} ${m[2]?.replace(/:\w+/g, ':p')}`);

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Route inventory (e2e)', () => {
  let app: INestApplication;
  let routes: DiscoveredRoute[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    await app.init();
    routes = discoverRoutes(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  const isPublic = (route: DiscoveredRoute): boolean => route.key in PUBLIC_ROUTES;
  const protectedRoutes = (): DiscoveredRoute[] => routes.filter((r) => !isPublic(r));

  it('finds every route the API reference documents, and no others', () => {
    const found = routes.map((r) => r.key.replace(/:\w+/g, ':p')).sort();
    expect(found.length).toBeGreaterThan(50);
    expect(found).toEqual([...documentedRoutes()].sort());
  });

  it('puts the JWT guard on every route that is not in the public allow-list', () => {
    const unguarded = protectedRoutes()
      .filter((r) => !r.guards.has(JwtAuthGuard))
      .map((r) => r.key);
    expect(
      unguarded,
      `routes without JwtAuthGuard that are not in PUBLIC_ROUTES: ${unguarded.join(', ')}`,
    ).toEqual([]);
  });

  it('keeps the allow-list honest: no stale entries, no JWT-protected route listed as public', () => {
    const live = new Map(routes.map((r) => [r.key, r]));
    const stale = Object.keys(PUBLIC_ROUTES).filter((key) => !live.has(key));
    expect(stale, `PUBLIC_ROUTES entries that match no route: ${stale.join(', ')}`).toEqual([]);
    const listedButGuarded = routes
      .filter((r) => isPublic(r) && r.guards.has(JwtAuthGuard))
      .map((r) => r.key);
    expect(listedButGuarded).toEqual([]);
  });

  it('requires the substitute guard on every public route that names one', () => {
    for (const [key, entry] of Object.entries(PUBLIC_ROUTES)) {
      if (!entry.guard) continue;
      expect(routes.find((r) => r.key === key)?.guards.has(entry.guard), `${key}`).toBe(true);
    }
  });

  it('refuses a request without a token on every protected route, as the app actually serves it', async () => {
    const server = app.getHttpServer();
    for (const route of protectedRoutes()) {
      const url = servedAt(route.path).replace(/:\w+/g, 'x');
      const bare = await request(server)[route.method.toLowerCase() as 'get'](url);
      const junk = await request(server)
        [route.method.toLowerCase() as 'get'](url)
        .set('Authorization', 'Bearer not.a.jwt');
      expect([bare.status, junk.status], route.key).toEqual([401, 401]);
      expect(bare.body, route.key).toMatchObject({
        success: false,
        error: { code: 'UNAUTHORIZED' },
      });
    }
  });

  it('refuses the worker callback without a valid signature', async () => {
    const res = await request(app.getHttpServer())
      .post('/internal/jobs/x/callback')
      .send({ jobId: 'x' });
    expect(res.status).toBe(403);
  });

  it('never lets a role restriction go unenforced: @Roles needs RolesGuard on the route', () => {
    // The vendor routes are the first to use @Roles (admin and analytics are still stubs, so the rest of
    // the RBAC matrix of SECURITY.md §3.2 is not enforceable yet). The guard must come with every @Roles.
    const ignored = routes.filter((r) => r.hasRoles && !r.guards.has(RolesGuard));
    expect(ignored.map((r) => r.key)).toEqual([]);
  });

  it('restricts the vendor routes by role, and leaves only registration open to any signed-in user', () => {
    const vendorRoutes = routes.filter((r) => r.path.startsWith('/vendors'));
    expect(vendorRoutes.map((r) => r.key)).toEqual(
      [
        'GET /vendors/me',
        'GET /vendors/me/analytics',
        'POST /vendors/me/api-keys',
        'DELETE /vendors/me/api-keys',
        'POST /vendors/register',
        'POST /vendors/me/catalog',
        'GET /vendors/me/catalog',
        'GET /vendors/me/catalog/:id',
        'PUT /vendors/me/catalog/:id',
        'PATCH /vendors/me/catalog/:id',
        'DELETE /vendors/me/catalog/:id',
      ].sort((a, b) => a.localeCompare(b)),
    );
    expect(vendorRoutes.filter((r) => !r.hasRoles).map((r) => r.key)).toEqual([
      'POST /vendors/register',
    ]);
  });

  describe('rate limiting', () => {
    it('no route opts out of the throttler', () => {
      expect(routes.filter((r) => r.skipsThrottle).map((r) => r.key)).toEqual([]);
    });

    it('every public route has its own limit or a recorded reason for the default', () => {
      const undecided = routes
        .filter((r) => isPublic(r) && !r.hasOwnThrottle)
        .filter((r) => !PUBLIC_ROUTES[r.key]?.defaultThrottle)
        .map((r) => r.key);
      expect(undecided).toEqual([]);
    });

    it('every other route has its own limit or is a reviewed default-limit route', () => {
      const undecided = protectedRoutes()
        .filter((r) => !r.hasOwnThrottle && !DEFAULT_THROTTLE_OK.has(r.key))
        .map((r) => r.key);
      expect(undecided, `add a @Throttle or list these in DEFAULT_THROTTLE_OK`).toEqual([]);
    });

    it('does not keep a default-limit entry for a route that now has its own limit or is gone', () => {
      const live = new Map(routes.map((r) => [r.key, r]));
      const stale = [...DEFAULT_THROTTLE_OK].filter((key) => {
        const route = live.get(key);
        return route === undefined || route.hasOwnThrottle;
      });
      expect(stale).toEqual([]);
    });

    it('counts requests with the global 100/min throttler', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/jobs');
      expect(res.headers['x-ratelimit-limit']).toBe('100');
    });
  });

  it('keeps the worker callback out of the public OpenAPI document (SECURITY.md §6.2)', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const internal = Object.keys(document.paths).filter((path) => path.includes('/internal/'));
    expect(internal).toEqual([]);
    expect(Object.keys(document.paths).length).toBeGreaterThan(30);
  });

  it('serves no admin, size or public catalog routes yet, and only the shopper event ingest under /catalog', () => {
    // SECURITY.md §3.2's RBAC matrix and §4.2's vendor isolation have nothing to enforce until one
    // exists. The day a route appears here, it needs @Roles + RolesGuard and a data-isolation test.
    // (The vendor routes, /vendors/me/catalog and /vendors/me/analytics included, are covered by the test
    // above and by data-isolation.e2e-spec.ts.) `POST /catalog/events` is a shopper's own write: it takes the
    // user from the token and the vendor from the item, and answers the same whatever happened.
    const stub = routes.filter((r) => /^\/(analytics|admin|size|b2b|catalog)(\/|$)/.test(r.path));
    expect(stub.map((r) => r.key)).toEqual(['POST /catalog/events']);
  });

  describe('tokens the JWT guard must refuse', () => {
    const b64 = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
    const forged = (): { signed: JwtService; wrong: JwtService } => {
      const secret = app.get(ConfigService).getOrThrow<string>('jwt.accessSecret');
      return {
        signed: new JwtService({ secret }),
        wrong: new JwtService({ secret: `${secret}-not-the-secret` }),
      };
    };
    const asBearer = (token: string): Promise<request.Response> =>
      request(app.getHttpServer()).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);

    it.each([
      [
        'unsigned (alg none)',
        () => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'x', type: 'access' })}.`,
      ],
      [
        'signed with another secret',
        () => forged().wrong.sign({ sub: 'x', role: 'ADMIN', type: 'access' }),
      ],
      [
        'a refresh-typed token',
        () => forged().signed.sign({ sub: 'x', role: 'CONSUMER', type: 'refresh' }),
      ],
      ['a token with no type', () => forged().signed.sign({ sub: 'x', role: 'CONSUMER' })],
      ['expired', () => forged().signed.sign({ sub: 'x', type: 'access' }, { expiresIn: -10 })],
      [
        'for an account that does not exist',
        () =>
          forged().signed.sign({
            sub: 'cmgone0000000000000000000',
            role: 'CONSUMER',
            type: 'access',
          }),
      ],
    ])('refuses a token that is %s with 401', async (_name, make) => {
      const res = await asBearer(make());
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
  });
});
