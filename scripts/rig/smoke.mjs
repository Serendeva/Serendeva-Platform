/**
 * Smoke test for the local rig (docs/DEPLOYMENT.md, "Local rig"). Run it as `pnpm rig:smoke` after
 * `pnpm rig:up`. Plain Node ESM with JSDoc types (checked with `tsc --checkJs`), so it adds no dependency.
 *
 * What it proves, in order:
 *  1. The API reports ready.
 *  2. A new account uploads two garment photos; each upload is answered 202 and leaves a queued
 *     `garment:process` job. The API writes the original to the assets bucket before it creates that job,
 *     so a 202 means the bucket accepted the write.
 *  3. The real AI worker processes both (background removal with U2-Netp, classification with FashionCLIP,
 *     thumbnail and colours with Pillow): each job ends COMPLETED, the garment is READY with a thumbnail,
 *     and, against the rig's real S3 policies (docs/decisions/worker-bucket.md), the cut-out and thumbnail
 *     were promoted from the worker bucket into the assets bucket and the staged copies removed.
 *  4. A real `outfit:recommend` round trip: API -> Redis -> AI worker -> result -> API.
 *  5. A real `avatar:generate` round trip from saved measurements: the avatar ends READY, its model and thumbnail are
 *     a real .glb and a real .webp, and both were promoted into the assets bucket. With `RIG_BODY_PHOTO=/path/to/photo.jpg`
 *     (a whole-body photo of one standing person, feet included; never commit one) the photo flow runs too, and it
 *     also proves the body photo is gone from the worker bucket afterwards.
 *
 * It no longer stages files and posts signed callbacks itself (it did while no worker took garment jobs): a
 * live worker would race it. A result that names another account's file is refused by the API: that is
 * covered by apps/api/test/wardrobe.e2e-spec.ts and, against the real S3 server, by worker-bucket.rig.spec.ts.
 *
 * Output never contains a token, a secret or a signed URL. Garments it creates are deleted at the end (their
 * originals leave the bucket); the account stays in the throwaway rig database.
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { getObjectStatus, signedRequest } from './s3-signed.mjs';

const API_URL = (process.env.RIG_API_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
const STEP_TIMEOUT_MS = Number(process.env.RIG_STEP_TIMEOUT_MS ?? 60_000);
const POLL_INTERVAL_MS = 500;
const IMAGE_SIZE_PX = 400; // the API rejects anything under 300 px a side
const PASSWORD = 'SecureP@ss123';
/**
 * How long the requests that the latency budgets name took, in milliseconds (OPERATIONS_AND_RELIABILITY.md
 * section 1: a garment upload, 1.5 s; a job enqueue endpoint, 300 ms). Printed as one `smoke-timings` line
 * when RIG_SMOKE_TIMINGS=1, which `pnpm qa:queue-wait` sets and reads back. Otherwise the output is unchanged.
 */
const timings = {
  upload: /** @type {number[]} */ ([]),
  enqueue: /** @type {number[]} */ ([]),
  /** From the start of a garment upload until its `garment:process` job is seen COMPLETED. */
  garment: /** @type {number[]} */ ([]),
  /** From the start of an avatar request until the avatar is seen READY. */
  avatar: /** @type {number[]} */ ([]),
};
/** Milliseconds the last `request()` took, from sending it to reading the whole answer. */
let lastRequestMs = 0;
const S3_ENDPOINT = process.env.RIG_S3_ENDPOINT ?? 'http://127.0.0.1:9000';

const GARMENT_PROCESS = 'garment:process';
const OUTFIT_RECOMMEND = 'outfit:recommend';

/**
 * @template T
 * @typedef {{ success: boolean, data: T }} Envelope
 */
/**
 * @template T
 * @typedef {{ status: number, body: Envelope<T> | undefined }} ApiResult
 */
/** @typedef {{ accessToken: string }} AuthData */
/** @typedef {{ id: string, status: string, category: string | null, thumbnailUrl: string | null }} GarmentData */
/** @typedef {{ id: string, type: string, status: string, entityId: string | null, errorCode?: string | null }} JobData */
/** @typedef {{ jobId: string }} SuggestionsQueued */
/** @typedef {{ id: string, status: string, meshUrl: string | null, thumbnailUrl: string | null, polyCount: number | null }} AvatarData */
/** @typedef {{ endpoint: string, accessKey: string, secretKey: string }} S3Access */
/** @typedef {{ id: string }} SuggestedOutfit */
/** @typedef {readonly [number, number, number]} Rgb */

class SmokeFailure extends Error {}

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  throw new SmokeFailure(message);
}

/** @param {string} message */
function step(message) {
  console.log(`- ${message}`);
}

/** @param {string} name */
function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    fail(`${name} is not set. Run this through 'pnpm rig:smoke', which loads docker/rig/rig.env.`);
  }
  return value;
}

/**
 * A garment-shaped picture, built by hand so the script needs no image library: a shirt (body and sleeves)
 * in the given colour on a light floor. A flat colour has no subject, so the real background remover would
 * rightly answer "no garment"; this does have one.
 * @param {number} sizePx
 * @param {Rgb} rgb
 */
function shirtPng(sizePx, rgb) {
  /**
   * @param {string} type
   * @param {Buffer} data
   */
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(sizePx, 0);
  header.writeUInt32BE(sizePx, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  const floor = [235, 228, 215];
  const unit = sizePx / 480; // the shape below is drawn on a 480 px square and scaled
  /** @param {number} x @param {number} y */
  const isShirt = (x, y) => {
    const u = x / unit;
    const v = y / unit;
    const body = u >= 140 && u <= 340 && v >= 150 && v <= 400;
    const sleeves = u >= 90 && u <= 390 && v >= 150 && v <= 215;
    return body || sleeves;
  };
  const rows = [];
  for (let y = 0; y < sizePx; y += 1) {
    const row = Buffer.alloc(1 + sizePx * 3); // leading 0 = no PNG row filter
    for (let x = 0; x < sizePx; x += 1) {
      const colour = isShirt(x, y) ? rgb : floor;
      row.set(colour, 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * @template T
 * @param {string} method
 * @param {string} path
 * @param {{ token?: string, body?: string | FormData, headers?: Record<string, string> }} [options]
 * @returns {Promise<ApiResult<T>>}
 */
async function request(method, path, options = {}) {
  /** @type {Record<string, string>} */
  const headers = { ...options.headers };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const startedAt = performance.now();
  const response = await fetch(`${API_URL}${path}`, { method, headers, body: options.body }).catch(
    (/** @type {unknown} */ error) =>
      fail(
        `cannot reach ${API_URL}${path}: ${error instanceof Error ? error.message : 'unknown error'}`,
      ),
  );
  const text = await response.text();
  lastRequestMs = performance.now() - startedAt;
  /** @type {Envelope<T> | undefined} */
  let body;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  return { status: response.status, body };
}

/**
 * @template T
 * @param {string} method
 * @param {string} path
 * @param {unknown} payload
 * @param {string} [token]
 * @returns {Promise<ApiResult<T>>}
 */
function requestJson(method, path, payload, token) {
  return request(method, path, {
    token,
    body: JSON.stringify(payload),
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * Polls until `probe` returns a value, or fails with `what` after the step timeout. No fixed waits.
 * @template T
 * @param {string} what
 * @param {() => Promise<T | undefined>} probe
 * @returns {Promise<T>}
 */
async function until(what, probe) {
  const deadline = Date.now() + STEP_TIMEOUT_MS;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() >= deadline) {
      fail(`timed out after ${STEP_TIMEOUT_MS / 1000}s waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

/**
 * @template T
 * @param {ApiResult<T>} result
 * @param {number} expected
 * @param {string} what
 * @returns {T}
 */
function expectData(result, expected, what) {
  if (result.status !== expected || !result.body) {
    const hint = result.status >= 500 ? ' (look at: pnpm rig:logs)' : '';
    return fail(`${what}: expected HTTP ${expected}, got ${result.status}${hint}`);
  }
  return result.body.data;
}

async function waitUntilReady() {
  await until('the API to report ready (is the rig up? run pnpm rig:up)', async () => {
    const response = await fetch(`${API_URL}/health/ready`).catch(() => undefined);
    return response?.ok ? true : undefined;
  });
}

async function registerAccount() {
  const email = `smoke-${randomBytes(6).toString('hex')}@rig-smoke.test`;
  /** @type {ApiResult<AuthData>} */
  const result = await requestJson('POST', '/api/v1/auth/register', {
    email,
    password: PASSWORD,
    firstName: 'Rig',
    lastName: 'Smoke',
  });
  return expectData(result, 201, 'register').accessToken;
}

/**
 * @param {string} token
 * @param {string} name
 * @param {Rgb} rgb
 * @returns {Promise<GarmentData>}
 */
async function uploadGarment(token, name, rgb) {
  const form = new FormData();
  form.set('name', name);
  form.set(
    'image',
    new Blob([new Uint8Array(shirtPng(IMAGE_SIZE_PX, rgb))], { type: 'image/png' }),
    `${name}.png`,
  );
  const result = await request('POST', '/api/v1/wardrobe/garments', { token, body: form });
  timings.upload.push(lastRequestMs);
  return expectData(result, 202, `upload ${name}`);
}

/**
 * @param {string} token
 * @param {string} type
 * @param {string} entityId
 * @returns {Promise<JobData | undefined>}
 */
async function findJob(token, type, entityId) {
  /** @type {ApiResult<JobData[]>} */
  const result = await request(
    'GET',
    `/api/v1/jobs?type=${encodeURIComponent(type)}&pageSize=100`,
    {
      token,
    },
  );
  return expectData(result, 200, `list ${type} jobs`).find((job) => job.entityId === entityId);
}

/**
 * @param {string} token
 * @param {string} jobId
 * @returns {Promise<JobData>}
 */
async function getJob(token, jobId) {
  return expectData(await request('GET', `/api/v1/jobs/${jobId}`, { token }), 200, 'get job');
}

/**
 * The account id inside an access token (its `sub` claim). Only read, never verified: the API does that.
 * @param {string} token
 * @returns {string}
 */
function userIdOf(token) {
  const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
  return typeof payload.sub === 'string' ? payload.sub : fail('the access token has no subject');
}

/** @param {string} prefix */
function s3User(prefix) {
  return {
    endpoint: S3_ENDPOINT,
    accessKey: requireEnv(`${prefix}_ACCESS_KEY`),
    secretKey: requireEnv(`${prefix}_SECRET_KEY`),
  };
}

/** The first bytes of what a signed URL serves, to tell a real .glb or .webp from an error page. @param {string} url */
async function firstBytes(url) {
  const response = await fetch(url);
  if (!response.ok) fail(`an avatar file could not be read (HTTP ${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * One avatar round trip: ask for it, wait for the real worker, check what it made. Returns how long it took.
 * @param {string} token
 * @param {string} userId
 * @param {FormData | undefined} form  the photos, or undefined to build from the saved measurements
 * @param {{ assetsBucket: string, workerBucket: string, workerReadS3: S3Access, workerWriteS3: S3Access }} rig
 */
async function avatarRoundTrip(token, userId, form, rig) {
  const startedAt = performance.now();
  /** @type {ApiResult<AvatarData>} */
  const asked = form
    ? await request('POST', '/api/v1/avatar', { token, body: form })
    : await requestJson('POST', '/api/v1/avatar', {}, token);
  expectData(asked, 202, 'create avatar');
  const avatar = await until(
    'the avatar to finish (is the worker up, built with INSTALL_AI and the pose model? pnpm rig:logs)',
    async () => {
      /** @type {ApiResult<AvatarData>} */
      const current = await request('GET', '/api/v1/avatar', { token });
      const data = expectData(current, 200, 'read avatar');
      return data.status === 'READY' || data.status === 'FAILED' ? data : undefined;
    },
  );
  timings.avatar.push(performance.now() - startedAt);
  if (avatar.status !== 'READY')
    fail(`the avatar ended ${avatar.status}, expected READY (pnpm rig:logs)`);
  if (!avatar.meshUrl || !avatar.thumbnailUrl || !avatar.polyCount)
    fail('the avatar is READY but has no model, thumbnail or polygon count');

  const glb = await firstBytes(avatar.meshUrl);
  if (Buffer.from(glb.subarray(0, 4)).toString('latin1') !== 'glTF' || glb.length < 1000)
    fail('the avatar model is not a .glb');
  const webp = await firstBytes(avatar.thumbnailUrl);
  const riff = Buffer.from(webp.subarray(0, 4)).toString('latin1');
  const kind = Buffer.from(webp.subarray(8, 12)).toString('latin1');
  if (riff !== 'RIFF' || kind !== 'WEBP') fail('the avatar thumbnail is not a .webp');

  const folder = `users/${userId}/avatar/${avatar.id}/`;
  for (const key of [`${folder}model.glb`, `${folder}thumb.webp`]) {
    const promoted = await getObjectStatus(rig.workerReadS3, rig.assetsBucket, key);
    if (promoted !== 200)
      fail(`an avatar file was not promoted into the assets bucket (HTTP ${promoted})`);
    const staged = await getObjectStatus(rig.workerWriteS3, rig.workerBucket, key);
    if (staged !== 404)
      fail(`a promoted avatar file was left in the worker bucket (HTTP ${staged})`);
  }
  // No body photo may outlive the job: the worker deletes them before it writes the avatar.
  const left = await signedRequest(rig.workerWriteS3, 'GET', `/${rig.workerBucket}`, {
    query: { 'list-type': '2', prefix: `tmp/body-photos/${userId}/` },
  });
  if (left.status !== 200) fail(`the worker bucket could not be listed (HTTP ${left.status})`);
  if (left.text.includes('<Key>'))
    fail('a body photo is still in the worker bucket after the avatar was made');
  return {
    seconds: ((timings.avatar.at(-1) ?? 0) / 1000).toFixed(1),
    polyCount: avatar.polyCount,
    glbKb: Math.round(glb.length / 1024),
  };
}

async function run() {
  const assetsBucket = requireEnv('S3_ASSETS_BUCKET');
  const workerBucket = requireEnv('S3_WORKER_BUCKET');
  const workerWriteS3 = s3User('S3_WORKER_WRITE');
  const workerReadS3 = s3User('S3_WORKER_READ');
  /** @type {string[]} */
  const garmentIds = [];
  let token = '';

  step(`waiting for the API at ${API_URL}`);
  await waitUntilReady();

  try {
    step('registering a throwaway account');
    token = await registerAccount();
    const userId = userIdOf(token);

    step('uploading two garment photos (written to the assets bucket)');
    /** @type {Array<{ name: string, rgb: Rgb, category: string }>} */
    const plan = [
      { name: 'rig-smoke-top', rgb: [51, 102, 153], category: 'TOP' },
      { name: 'rig-smoke-bottom', rgb: [34, 34, 34], category: 'BOTTOM' },
    ];
    /** @type {Array<{ name: string, category: string, garment: GarmentData, job: JobData, startedAt: number }>} */
    const uploads = [];
    for (const { name, rgb, category } of plan) {
      const startedAt = performance.now();
      const garment = await uploadGarment(token, name, rgb);
      garmentIds.push(garment.id);
      const job = await findJob(token, GARMENT_PROCESS, garment.id);
      if (!job) fail(`no garment:process job for ${name}`);
      uploads.push({ name, category, garment, job, startedAt });
    }
    step('each upload left a garment:process job');

    step(
      'waiting for the real worker to process each garment (cut-out, classification, thumbnail)',
    );
    for (const { name, category, garment, job, startedAt } of uploads) {
      const finished = await until(
        `garment:process job ${job.id} to finish (is the worker up, with its model weights? pnpm rig:logs)`,
        async () => {
          const current = await getJob(token, job.id);
          return current.status === 'COMPLETED' || current.status === 'FAILED'
            ? current
            : undefined;
        },
      );
      timings.garment.push(performance.now() - startedAt);
      if (finished.status !== 'COMPLETED') {
        const code = finished.errorCode ? ` (${finished.errorCode})` : '';
        fail(`garment:process for ${name} ended ${finished.status}${code}, expected COMPLETED`);
      }

      const folder = `users/${userId}/garments/${garment.id}/`;
      for (const key of [`${folder}processed.png`, `${folder}thumb.webp`]) {
        const promoted = await getObjectStatus(workerReadS3, assetsBucket, key);
        if (promoted !== 200)
          fail(`a result was not promoted into the assets bucket (HTTP ${promoted})`);
        const staged = await getObjectStatus(workerWriteS3, workerBucket, key);
        if (staged !== 404)
          fail(`a promoted result was left in the worker bucket (HTTP ${staged})`);
      }

      /** @type {ApiResult<GarmentData>} */
      const detail = await request('GET', `/api/v1/wardrobe/garments/${garment.id}`, { token });
      const ready = expectData(detail, 200, `read garment ${name}`);
      if (ready.status !== 'READY') fail(`garment ${name} is ${ready.status}, expected READY`);
      if (!ready.thumbnailUrl) fail(`garment ${name} is READY but has no thumbnail`);
      const seconds = ((timings.garment.at(-1) ?? 0) / 1000).toFixed(1);
      step(
        `${name} is READY after ${seconds} s, category ${ready.category ?? 'left empty (confidence under 0.6)'}`,
      );
      if (!ready.category) {
        // The platform trusts a classification only at 0.6 or more and otherwise leaves the category for the
        // person to confirm; a flat shirt drawing is often below that. Do what the person would, so the
        // outfit step below has categories to work with.
        const confirmed = await requestJson(
          'PATCH',
          `/api/v1/wardrobe/garments/${garment.id}`,
          { category },
          token,
        );
        expectData(confirmed, 200, `confirm the category of ${name}`);
        step(`${name}: category confirmed as ${category}, as a person would`);
      }
    }
    step(
      'both cut-outs and thumbnails were promoted into the assets bucket and left the worker bucket',
    );

    step('asking for daily outfit suggestions (queues outfit:recommend)');
    /** @type {ApiResult<SuggestionsQueued>} */
    const queuedResult = await request('GET', '/api/v1/outfits/suggestions/daily?refresh=true', {
      token,
    });
    timings.enqueue.push(lastRequestMs);
    const queued = expectData(queuedResult, 202, 'daily suggestions');

    step('waiting for the real worker to complete the job');
    const finished = await until(
      `outfit:recommend job ${queued.jobId} to finish (is the worker up? pnpm rig:logs)`,
      async () => {
        const job = await getJob(token, queued.jobId);
        return job.status === 'COMPLETED' || job.status === 'FAILED' ? job : undefined;
      },
    );
    if (finished.type !== OUTFIT_RECOMMEND) {
      fail(`job ${finished.id} is ${finished.type}, expected ${OUTFIT_RECOMMEND}`);
    }
    if (finished.status !== 'COMPLETED') {
      fail(`outfit:recommend ended ${finished.status}, expected COMPLETED`);
    }

    step('reading the suggestions the worker produced');
    /** @type {ApiResult<SuggestedOutfit[]>} */
    const suggestionsResult = await request('GET', '/api/v1/outfits/suggestions/daily', { token });
    if (expectData(suggestionsResult, 200, 'read suggestions').length === 0) {
      fail('the job completed but no outfit was suggested');
    }

    const rig = { assetsBucket, workerBucket, workerReadS3, workerWriteS3 };
    step('granting body-data consent and saving measurements');
    expectData(
      await requestJson('PUT', '/api/v1/users/me/consents/body-data', { granted: true }, token),
      200,
      'body-data consent',
    );
    expectData(
      await requestJson(
        'PUT',
        '/api/v1/users/me/body-metrics',
        { height: 175.5, chest: 96.2, waist: 82.1, hips: 98 },
        token,
      ),
      200,
      'save body measurements',
    );
    step(
      'creating an avatar from the measurements (queues avatar:generate, the real worker builds it)',
    );
    const fromMeasurements = await avatarRoundTrip(token, userId, undefined, rig);
    step(
      `the avatar is READY after ${fromMeasurements.seconds} s: a ${fromMeasurements.glbKb} KB .glb with ${fromMeasurements.polyCount} polygons and a .webp thumbnail, both promoted into the assets bucket`,
    );

    const photoPath = process.env.RIG_BODY_PHOTO;
    if (photoPath) {
      step(
        'creating an avatar from a body photo (RIG_BODY_PHOTO): the photo must be gone afterwards',
      );
      const form = new FormData();
      form.set('heightCm', '170');
      form.set(
        'frontPhoto',
        new Blob([await readFile(photoPath)], { type: 'image/jpeg' }),
        'front.jpg',
      );
      const fromPhoto = await avatarRoundTrip(token, userId, form, rig);
      step(
        `the avatar from the photo is READY after ${fromPhoto.seconds} s with ${fromPhoto.polyCount} polygons; no body photo is left in the worker bucket`,
      );
    } else {
      step(
        'photo flow skipped: set RIG_BODY_PHOTO=/path/to/whole-body-photo.jpg to run it (never commit a photo)',
      );
    }
  } finally {
    if (token) {
      step('deleting the garments this run created');
      for (const id of garmentIds) {
        const result = await request('DELETE', `/api/v1/wardrobe/garments/${id}`, { token });
        if (result.status >= 300) {
          console.error(`  could not delete garment ${id}: HTTP ${result.status}`);
        }
      }
    }
  }
}

run().then(
  () => {
    console.log('rig smoke: PASS');
    if (process.env.RIG_SMOKE_TIMINGS === '1')
      console.log(`smoke-timings ${JSON.stringify(timings)}`);
  },
  (/** @type {unknown} */ error) => {
    console.error(`rig smoke: FAIL: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  },
);
