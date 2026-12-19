import { type INestApplication, Controller, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

@Controller('echo')
class EchoController {
  @Post()
  echo(): { readonly ok: true } {
    return { ok: true };
  }
}

// `pnpm qa:api-fuzz` found that `Content-Type: ;` with a Content-Length made body-parser throw a plain
// TypeError (media-typer 1.1.0 refused the empty media type), which the API answered with a 500. The fix is
// media-typer 1.1.1, so this test guards the version in the lockfile, not code of ours.
describe('a request with a malformed Content-Type header', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [EchoController] }).compile();
    // Same options as main.ts: the raw body is kept, so Nest's own JSON parser is the one under test.
    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([[';'], ['; charset=utf-8'], ['   ;'], ['application/']])(
    'should not answer 5xx for Content-Type %j with an empty body',
    async (contentType) => {
      const res = await request(app.getHttpServer())
        .post('/echo')
        .set('Content-Type', contentType)
        .set('Content-Length', '0');

      expect(res.status).toBeLessThan(500);
    },
  );

  it('should not answer 5xx for Content-Type ";" with a body', async () => {
    const res = await request(app.getHttpServer())
      .post('/echo')
      .set('Content-Type', ';')
      .send('{"a":1}');

    expect(res.status).toBeLessThan(500);
  });
});
