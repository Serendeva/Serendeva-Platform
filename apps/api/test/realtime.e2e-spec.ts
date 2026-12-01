import * as crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { S3Client } from '@aws-sdk/client-s3';
import { WS_AUTH_REFUSED_CODE, WS_CONNECTION_EVENTS, WS_EVENTS } from '@serendeva/types';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { S3_CLIENT } from '../src/infrastructure/storage/storage.service';
import { RealtimeGateway } from '../src/modules/notification/realtime/realtime.gateway';
import { SocketIoAdapter } from '../src/modules/notification/realtime/socket-io.adapter';

const DOMAIN = '@e2e-realtime.test';
const INTERNAL_SECRET = process.env.INTERNAL_SERVICE_SECRET ?? 'change-me-dev-internal-secret';
const WAIT_MS = 3000;

interface User {
  id: string;
  token: string;
}

interface Received {
  readonly event: string;
  readonly payload: unknown;
}

/** A connected client plus everything the server pushed to it, in arrival order. */
interface Client {
  readonly socket: Socket;
  readonly inbox: Received[];
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Realtime gateway (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  let baseUrl: string;
  let seq = 0;
  const open: Socket[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(S3_CLIENT)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService): S3Client => {
          const client = new S3Client({
            region: 'auto',
            endpoint: config.get<string>('storage.endpoint'),
            credentials: {
              accessKeyId: config.get<string>('storage.accessKeyId') ?? '',
              secretAccessKey: config.get<string>('storage.secretAccessKey') ?? '',
            },
            forcePathStyle: true,
          });
          client.send = vi.fn(async () => ({
            Contents: [],
            IsTruncated: false,
          })) as unknown as typeof client.send;
          return client;
        },
      })
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
    // Same adapter main.ts installs: WebSocket-only, 1 KB inbound cap, HTTP's CORS origins.
    app.useWebSocketAdapter(new SocketIoAdapter(app));
    // Socket.io needs a real listening server (supertest's ephemeral one is not enough).
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    prisma = moduleRef.get(PrismaService);
    jwt = new JwtService({ secret: moduleRef.get(ConfigService).getOrThrow('jwt.accessSecret') });
  });

  afterEach(async () => {
    open.splice(0).forEach((socket) => socket.disconnect());
    const users = await prisma.user.findMany({
      where: { email: { contains: DOMAIN } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) await prisma.processingJob.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: { contains: DOMAIN } } });
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = (): ReturnType<typeof request> => request(baseUrl);

  async function newUser(): Promise<User> {
    const email = `u${Date.now()}-${++seq}${DOMAIN}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({ email, password: 'SecureP@ss123', firstName: 'A', lastName: 'B' })
      .expect(201);
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id, token: res.body.data.accessToken as string };
  }

  /** Opens a socket the way the mobile client does: token in `auth`, WebSocket only. */
  function rawSocket(auth: Record<string, unknown> | undefined): Socket {
    const socket = io(baseUrl, { transports: ['websocket'], auth, reconnection: false });
    open.push(socket);
    return socket;
  }

  function connect(token: string): Promise<Client> {
    const socket = rawSocket({ token });
    const inbox: Received[] = [];
    socket.onAny((event: string, payload: unknown) => inbox.push({ event, payload }));
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve({ socket, inbox }));
      socket.once('connect_error', reject);
    });
  }

  /** The error a refused handshake surfaces on the client. */
  function refusal(auth: Record<string, unknown> | undefined): Promise<Error & { data?: unknown }> {
    const socket = rawSocket(auth);
    return new Promise((resolve, reject) => {
      socket.once('connect', () => reject(new Error('handshake was accepted')));
      socket.once('connect_error', resolve);
    });
  }

  /** Polls until `condition` holds, so a broken pipeline fails fast with a clear message. */
  async function until(what: string, condition: () => boolean): Promise<void> {
    const deadline = Date.now() + WAIT_MS;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  const timeout = (ms: number): Promise<string> =>
    new Promise((resolve) => setTimeout(() => resolve('timed out'), ms));

  async function seedGarmentJob(user: User): Promise<{ jobId: string; garmentId: string }> {
    const garment = await prisma.garment.create({
      data: { userId: user.id, status: 'PROCESSING', originalImageKey: 'o.jpg' },
    });
    const job = await prisma.processingJob.create({
      data: {
        type: 'garment:process',
        status: 'PROCESSING',
        contractVersion: '1.1.0',
        payload: { garmentKey: `users/${user.id}/garments/${garment.id}/original.jpg` },
        inputHash: `hash_${garment.id}`,
        traceId: `trace_${garment.id}`,
        userId: user.id,
        entityId: garment.id,
        entityType: 'garment',
      },
    });
    return { jobId: job.id, garmentId: garment.id };
  }

  /** Delivers a COMPLETED result through the real signed worker callback. */
  async function deliverResult(jobId: string, garmentId: string): Promise<void> {
    // The result's files must sit in the job owner's own folder.
    const { userId } = await prisma.processingJob.findUniqueOrThrow({ where: { id: jobId } });
    const rawBody = JSON.stringify({
      contractVersion: '1.1.0',
      jobId,
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: garmentId,
      result: {
        processedImageKey: `users/${userId}/garments/${garmentId}/processed.png`,
        thumbnailKey: `users/${userId}/garments/${garmentId}/thumb.webp`,
        classification: {
          category: 'TOP',
          style: null,
          primaryColor: '#445566',
          secondaryColor: null,
          colorPalette: ['#445566'],
          fabric: null,
          tags: [],
          confidence: 0.95,
        },
        detectedMeasurements: null,
      },
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      workerVersion: 'e2e-realtime@1.0.0',
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = crypto
      .createHmac('sha256', INTERNAL_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');
    await http()
      .post(`/internal/jobs/${jobId}/callback`)
      .set('Content-Type', 'application/json')
      .set('X-Serendeva-Timestamp', timestamp)
      .set('X-Serendeva-Signature', signature)
      .send(rawBody)
      .expect(200);
  }

  const completedIds = (client: Client): string[] =>
    client.inbox
      .filter((m) => m.event === WS_EVENTS.JOB_COMPLETED)
      .map((m) => (m.payload as { jobId: string }).jobId);

  describe('handshake', () => {
    const refusedWith4401 = (error: Error & { data?: unknown }): void => {
      expect(error.message).toBe('Unauthorized');
      expect(error.data).toEqual({ code: WS_AUTH_REFUSED_CODE });
    };

    it('refuses a connection that presents no token', async () => {
      refusedWith4401(await refusal(undefined));
      refusedWith4401(await refusal({}));
    });

    it('refuses a garbage token', async () => {
      refusedWith4401(await refusal({ token: 'not-a-jwt' }));
    });

    it('refuses an expired access token', async () => {
      const user = await newUser();
      const expired = jwt.sign(
        { sub: user.id, type: 'access', exp: Math.floor(Date.now() / 1000) - 10 },
        {},
      );
      refusedWith4401(await refusal({ token: expired }));
    });

    it('refuses a refresh token (wrong type) even though its signature is valid', async () => {
      const user = await newUser();
      const refresh = jwt.sign({ sub: user.id, type: 'refresh' }, { expiresIn: 60 });
      refusedWith4401(await refusal({ token: refresh }));
    });

    it('does not read a token from the query string', async () => {
      const user = await newUser();
      const socket = io(`${baseUrl}?token=${user.token}`, {
        transports: ['websocket'],
        reconnection: false,
      });
      open.push(socket);
      const error = await new Promise<Error & { data?: unknown }>((resolve, reject) => {
        socket.once('connect', () => reject(new Error('handshake was accepted')));
        socket.once('connect_error', resolve);
      });
      refusedWith4401(error);
    });

    it('accepts a valid access token', async () => {
      const user = await newUser();
      const client = await connect(user.token);
      expect(client.socket.connected).toBe(true);
    });

    it('refuses a still-valid token once the account is pending deletion', async () => {
      const user = await newUser();
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      refusedWith4401(await refusal({ token: user.token }));
    });
  });

  describe('job results', () => {
    it('pushes job:completed to the owner only, and a safe projection of the result', async () => {
      const [a, b] = [await newUser(), await newUser()];
      const [clientA, clientB] = [await connect(a.token), await connect(b.token)];
      const jobA = await seedGarmentJob(a);
      const jobB = await seedGarmentJob(b);

      await deliverResult(jobA.jobId, jobA.garmentId);

      // Positive control: A really received it, so the pipeline works end to end...
      await until("A's job:completed", () => completedIds(clientA).length === 1);
      expect(completedIds(clientA)).toEqual([jobA.jobId]);
      // ...which makes B's silence meaningful (B had every chance to receive the same push).
      expect(clientB.inbox).toEqual([]);

      await deliverResult(jobB.jobId, jobB.garmentId);
      await until("B's job:completed", () => completedIds(clientB).length === 1);
      expect(completedIds(clientB)).toEqual([jobB.jobId]);
      expect(completedIds(clientA)).toEqual([jobA.jobId]);

      const pushed = clientA.inbox[0]?.payload as Record<string, unknown>;
      expect(pushed).toMatchObject({
        jobId: jobA.jobId,
        type: 'garment:process',
        entityId: jobA.garmentId,
        result: { garmentId: jobA.garmentId, category: 'TOP', primaryColor: '#445566' },
      });
      // Client-safe view only: no stored payload, no raw storage keys.
      expect(pushed).not.toHaveProperty('payload');
      expect(JSON.stringify(pushed)).not.toMatch(/processed\.png|thumb\.webp|users\//);
    });

    it('delivers every live socket of the same user', async () => {
      const user = await newUser();
      const [phone, tablet] = [await connect(user.token), await connect(user.token)];
      const job = await seedGarmentJob(user);

      await deliverResult(job.jobId, job.garmentId);

      await until(
        'both devices',
        () => completedIds(phone).length + completedIds(tablet).length === 2,
      );
      expect(completedIds(phone)).toEqual([job.jobId]);
      expect(completedIds(tablet)).toEqual([job.jobId]);
    });

    it('pushes exactly one event when the same result is delivered twice', async () => {
      const user = await newUser();
      const client = await connect(user.token);
      const first = await seedGarmentJob(user);
      const second = await seedGarmentJob(user);

      await deliverResult(first.jobId, first.garmentId);
      await deliverResult(first.jobId, first.garmentId); // replay: the job is already terminal
      // Ordering control: once the next job's event has arrived, any (wrongly) duplicated event
      // for the first job would already be in the inbox ahead of it.
      await deliverResult(second.jobId, second.garmentId);
      await until('both jobs', () => completedIds(client).length >= 2);
      await new Promise((r) => setTimeout(r, 150)); // let any stray late duplicate land

      expect(completedIds(client)).toEqual([first.jobId, second.jobId]);
    });
  });

  describe('connection lifecycle', () => {
    /** Resolves with the reason the SERVER gave when it dropped this client. */
    const disconnectReason = (client: Client): Promise<string> =>
      new Promise((resolve) => client.socket.once('disconnect', resolve));

    it('drops a socket when its token expires, and a fresh token reconnects', async () => {
      const user = await newUser();
      // Short-lived token minted here: the gateway reads `exp` from the token, not from server config.
      const shortLived = jwt.sign(
        { sub: user.id, type: 'access', exp: Math.floor(Date.now() / 1000) + 2 },
        {},
      );
      const client = await connect(shortLived);
      const reason = disconnectReason(client);
      expect(client.socket.connected).toBe(true);

      await expect(Promise.race([reason, timeout(4000)])).resolves.toBe('io server disconnect');
      expect(client.socket.connected).toBe(false);
      // An expiry is not an eviction: no signal, so the client knows to reconnect with a fresh token.
      expect(client.inbox).toEqual([]);

      const again = await connect(user.token);
      expect(again.socket.connected).toBe(true);
    });

    it('drops every live socket the moment the account is deleted', async () => {
      const user = await newUser();
      const client = await connect(user.token);
      const reason = disconnectReason(client);

      await http()
        .delete('/api/v1/users/me')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ password: 'SecureP@ss123' })
        .expect(202);

      await expect(Promise.race([reason, timeout(3000)])).resolves.toBe('io server disconnect');
    });

    it('evicts the OLDEST socket when a user opens a sixth', async () => {
      const user = await newUser();
      const clients: Client[] = [];
      for (let i = 0; i < 5; i++) {
        clients.push(await connect(user.token));
        await new Promise((r) => setTimeout(r, 10)); // distinct connection timestamps
      }
      const [oldest, ...rest] = clients;
      if (!oldest) throw new Error('test setup failed');

      const sixth = await connect(user.token);

      await until('the oldest socket to be dropped', () => !oldest.socket.connected);
      // It is told why, so a client that auto-reconnects can tell this from a token expiry.
      expect(oldest.inbox.map((m) => m.event)).toEqual([WS_CONNECTION_EVENTS.EVICTED]);
      expect([...rest, sixth].map((c) => c.socket.connected)).toEqual([
        true,
        true,
        true,
        true,
        true,
      ]);
    });

    it('ignores events a client sends, so one user cannot push to another', async () => {
      const [a, b] = [await newUser(), await newUser()];
      const [clientA, clientB] = [await connect(a.token), await connect(b.token)];
      const jobB = await seedGarmentJob(b);

      clientA.socket.emit(WS_EVENTS.JOB_COMPLETED, {
        jobId: 'forged',
        type: 'garment:process',
        entityId: null,
        result: null,
      });
      await deliverResult(jobB.jobId, jobB.garmentId);
      await until("B's real job:completed", () => completedIds(clientB).length >= 1);
      await new Promise((r) => setTimeout(r, 150)); // let a forged event land if it were relayed

      // Only the genuine server push, never the forgery.
      expect(completedIds(clientB)).toEqual([jobB.jobId]);
      expect(clientA.inbox).toEqual([]);
    });

    it('drops a client that sends a message over the 1 KB limit', async () => {
      const user = await newUser();
      const client = await connect(user.token);

      client.socket.emit('flood', 'x'.repeat(5000));

      await until('the oversized sender to be dropped', () => !client.socket.connected);
    });

    it('does not replay missed events, but GET /jobs still tells the truth', async () => {
      const user = await newUser();
      const finished = await seedGarmentJob(user);
      const running = await seedGarmentJob(user);

      // The callback answers before the server announces the result, so wait for the announcement to
      // go out (into an empty room) before anyone connects; otherwise a slow runner lets the client
      // connect first and receive it live, which is not what this test is about.
      const announced = vi.spyOn(app.get(RealtimeGateway), 'emitToUser');
      try {
        await deliverResult(finished.jobId, finished.garmentId); // nobody is connected
        await until('the announcement to be attempted', () => announced.mock.calls.length > 0);
      } finally {
        announced.mockRestore();
      }
      const client = await connect(user.token);
      await new Promise((r) => setTimeout(r, 300));

      expect(client.inbox).toEqual([]);
      const auth = { Authorization: `Bearer ${user.token}` };
      const active = await http().get('/api/v1/jobs?status=active').set(auth).expect(200);
      expect(active.body.data.map((j: { id: string }) => j.id)).toEqual([running.jobId]);
      const done = await http().get(`/api/v1/jobs/${finished.jobId}`).set(auth).expect(200);
      expect(done.body.data.status).toBe('COMPLETED');
    });

    it('never lets a broken realtime layer affect job completion', async () => {
      const user = await newUser();
      await connect(user.token);
      const job = await seedGarmentJob(user);
      const emit = vi.spyOn(app.get(RealtimeGateway), 'emitToUser').mockImplementation(() => {
        throw new Error('socket layer down');
      });
      try {
        await deliverResult(job.jobId, job.garmentId); // still answers 200

        await until('the emit to be attempted', () => emit.mock.calls.length > 0);
        const row = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.jobId } });
        expect(row.status).toBe('COMPLETED');
      } finally {
        emit.mockRestore();
      }
    });
  });
});
