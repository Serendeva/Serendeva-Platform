/**
 * Smoke test for the local rig (docs/DEPLOYMENT.md, "Local rig"). Run it as `pnpm rig:smoke` after
 * `pnpm rig:up`. Plain Node ESM with JSDoc types (checked with `tsc --checkJs`), so it adds no dependency.
 *
 * What it proves, in order:
 *  1. The API reports ready.
 *  2. A new account uploads two garment photos; each upload is answered 202 and leaves a queued
 *     `garment:process` job. The API writes the original to R2 before it creates that job, so a 202 means the
 *     real bucket accepted the write.
 *  3. A real `outfit:recommend` round trip: API -> Redis -> AI worker -> result -> API.
 *
 * What it does NOT prove: that a garment is processed. No `garment:process` handler is registered in the
 * worker yet (BL-103 covers that), so step 3 first marks both garments READY through the API's signed
 * callback, signing as the worker would. That exercises the callback and the result handler, not the worker.
 *
 * Output never contains a token, a secret or a signed URL. Garments it creates are deleted at the end (their
 * originals leave the bucket); the account stays in the throwaway rig database.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const API_URL = (process.env.RIG_API_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
const STEP_TIMEOUT_MS = Number(process.env.RIG_STEP_TIMEOUT_MS ?? 60_000);
const POLL_INTERVAL_MS = 500;
const IMAGE_SIZE_PX = 300; // the API rejects anything under 300 px a side
const PASSWORD = 'SecureP@ss123';

const GARMENT_PROCESS = 'garment:process';
const OUTFIT_RECOMMEND = 'outfit:recommend';
const CONTRACT_SCHEMA_PATH = new URL(
  '../../packages/types/schema/contracts.schema.json',
  import.meta.url,
);

/**
 * @template T
 * @typedef {{ success: boolean, data: T }} Envelope
 */
/**
 * @template T
 * @typedef {{ status: number, body: Envelope<T> | undefined }} ApiResult
 */
/** @typedef {{ accessToken: string }} AuthData */
/** @typedef {{ id: string, status: string }} GarmentData */
/** @typedef {{ id: string, type: string, status: string, entityId: string | null }} JobData */
/** @typedef {{ jobId: string }} SuggestionsQueued */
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

/** The contract version the API stamps on its jobs, read from the generated schema both repos share. */
function readContractVersion() {
  /** @type {unknown} */
  const schema = JSON.parse(readFileSync(CONTRACT_SCHEMA_PATH, 'utf8'));
  if (
    typeof schema !== 'object' ||
    schema === null ||
    !('contractVersion' in schema) ||
    typeof schema.contractVersion !== 'string'
  ) {
    return fail('packages/types/schema/contracts.schema.json has no contractVersion');
  }
  return schema.contractVersion;
}

/**
 * A solid-colour PNG, built by hand so the script needs no image library.
 * @param {number} sizePx
 * @param {Rgb} rgb
 */
function solidPng(sizePx, rgb) {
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
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(2, 9); // colour type: truecolour
  const pixelBytes = Array.from({ length: sizePx }, () => rgb).flat();
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(pixelBytes)]); // leading 0 = no PNG row filter
  const pixels = Buffer.concat(Array.from({ length: sizePx }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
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
  const response = await fetch(`${API_URL}${path}`, { method, headers, body: options.body }).catch(
    (/** @type {unknown} */ error) =>
      fail(
        `cannot reach ${API_URL}${path}: ${error instanceof Error ? error.message : 'unknown error'}`,
      ),
  );
  const text = await response.text();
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
    new Blob([new Uint8Array(solidPng(IMAGE_SIZE_PX, rgb))], { type: 'image/png' }),
    `${name}.png`,
  );
  const result = await request('POST', '/api/v1/wardrobe/garments', { token, body: form });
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
 * Signs a worker result the way serendeva-ai does (CONTRACTS_AND_EVENTS.md §4.4) and posts it.
 * @param {string} secret
 * @param {string} contractVersion
 * @param {JobData} job
 * @param {string} category
 */
async function postSignedGarmentResult(secret, contractVersion, job, category) {
  const garmentId = job.entityId ?? fail(`job ${job.id} has no garment`);
  const now = new Date().toISOString();
  const body = JSON.stringify({
    contractVersion,
    jobId: job.id,
    type: GARMENT_PROCESS,
    status: 'COMPLETED',
    entityId: garmentId,
    result: {
      processedImageKey: `rig-smoke/${garmentId}/processed.png`,
      thumbnailKey: `rig-smoke/${garmentId}/thumb.webp`,
      classification: {
        category,
        style: null,
        primaryColor: '#336699',
        secondaryColor: null,
        colorPalette: ['#336699'],
        fabric: null,
        tags: [],
        confidence: 0.95,
      },
      detectedMeasurements: null,
    },
    error: null,
    startedAt: now,
    finishedAt: now,
    workerVersion: 'rig-smoke',
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  const response = await fetch(`${API_URL}/internal/jobs/${job.id}/callback`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-serendeva-signature': signature,
      'x-serendeva-timestamp': timestamp,
    },
    body,
  });
  if (response.status !== 200) {
    fail(`signed callback for garment ${garmentId}: expected HTTP 200, got ${response.status}`);
  }
}

async function run() {
  const secret = requireEnv('INTERNAL_SERVICE_SECRET');
  const contractVersion = readContractVersion();
  /** @type {string[]} */
  const garmentIds = [];
  let token = '';

  step(`waiting for the API at ${API_URL}`);
  await waitUntilReady();

  try {
    step('registering a throwaway account');
    token = await registerAccount();

    step('uploading two garment photos (real R2 write)');
    /** @type {Array<{ name: string, rgb: Rgb, category: string }>} */
    const plan = [
      { name: 'rig-smoke-top', rgb: [51, 102, 153], category: 'TOP' },
      { name: 'rig-smoke-bottom', rgb: [34, 34, 34], category: 'BOTTOM' },
    ];
    /** @type {Array<{ job: JobData, category: string }>} */
    const queuedJobs = [];
    for (const { name, rgb, category } of plan) {
      const garment = await uploadGarment(token, name, rgb);
      garmentIds.push(garment.id);
      const job = await findJob(token, GARMENT_PROCESS, garment.id);
      if (!job) fail(`no queued garment:process job for ${name}`);
      queuedJobs.push({ job, category });
    }
    step('each upload left a queued garment:process job');

    step(
      'marking both garments READY through the signed callback (stands in for the unregistered garment worker)',
    );
    for (const { job, category } of queuedJobs) {
      await postSignedGarmentResult(secret, contractVersion, job, category);
    }

    step('asking for daily outfit suggestions (queues outfit:recommend)');
    /** @type {ApiResult<SuggestionsQueued>} */
    const queuedResult = await request('GET', '/api/v1/outfits/suggestions/daily?refresh=true', {
      token,
    });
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
  () => console.log('rig smoke: PASS'),
  (/** @type {unknown} */ error) => {
    console.error(`rig smoke: FAIL: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  },
);
