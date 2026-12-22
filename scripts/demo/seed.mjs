/**
 * Demo data for the local rig (docs/DEMO.md). Run it as `pnpm demo:seed` after `pnpm rig:up`. Plain Node ESM with
 * JSDoc types (checked with `tsc --checkJs`), so it adds no dependency.
 *
 * It goes through the real API, so every garment and the avatar are made by the real AI worker, exactly as in the
 * app. It creates, or tops up when they already exist:
 *  - a shopper (mobile app) with six garments, two outfits (one worn today), style preferences, three upcoming
 *    calendar events, saved measurements and an avatar;
 *  - a vendor (web portal) with two catalog items.
 *
 * Run it again at any time: what already exists (matched by name or title) is left alone. Events lie in the days
 * after the run, so a run on a later day adds new upcoming ones. To start from nothing, `pnpm rig:down -v` wipes
 * the rig.
 *
 * It refuses any API that is not on this machine: the demo password is public. The rig sends no email, so the
 * verification link is read from the API's log (`docker compose logs api`), as a person would read their inbox.
 * Output never contains a token or a signed URL.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const API_URL = (process.env.RIG_API_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const STEP_TIMEOUT_MS = Number(process.env.RIG_STEP_TIMEOUT_MS ?? 120_000);
const POLL_INTERVAL_MS = 1_000;
/** The API keeps at most five garments processing per account (429 JOB_QUEUE_LIMIT). */
const MAX_PROCESSING = 5;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PHOTO_DIR = path.join(REPO_ROOT, 'scripts/demo/photos');
const COMPOSE = [
  'compose',
  '--env-file',
  'docker/rig/rig.env',
  '-f',
  'docker/rig/docker-compose.rig.yml',
];
/** Sri Lanka has no daylight saving, so the offset is fixed. */
const TIMEZONE = 'Asia/Colombo';
const UTC_OFFSET = '+05:30';

/** Public on purpose: it only ever works on a rig on this machine (see the host check). */
const DEMO_PASSWORD = 'Monsoon-Batik-Lagoon-84';

/** @typedef {{ email: string, firstName: string, lastName: string }} Person */

/** @type {Person} */
const SHOPPER = { email: 'shopper@demo.serendeva.test', firstName: 'Nimali', lastName: 'Perera' };
/** @type {Person} */
const VENDOR_OWNER = {
  email: 'vendor@demo.serendeva.test',
  firstName: 'Kasun',
  lastName: 'Fernando',
};
const VENDOR = {
  name: 'Lanka Linen Studio',
  contactEmail: VENDOR_OWNER.email,
  websiteUrl: 'https://example.com',
};

/**
 * @typedef {{ file: string, name: string, category: string, style: string, season: string[], isFavorite: boolean }} WardrobeItem
 * @type {readonly WardrobeItem[]}
 */
const WARDROBE = [
  {
    file: 'grey-embroidered-shirt.jpg',
    name: 'Grey embroidered shirt',
    category: 'TOP',
    style: 'SMART_CASUAL',
    season: ['SPRING', 'AUTUMN'],
    isFavorite: true,
  },
  {
    file: 'blue-check-shirt.jpg',
    name: 'Blue check shirt',
    category: 'TOP',
    style: 'CASUAL',
    season: ['ALL_SEASON'],
    isFavorite: false,
  },
  {
    file: 'brown-work-jeans.jpg',
    name: 'Brown work jeans',
    category: 'BOTTOM',
    style: 'CASUAL',
    season: ['AUTUMN', 'WINTER'],
    isFavorite: false,
  },
  {
    file: 'blue-denim-trousers.jpg',
    name: 'Blue denim trousers',
    category: 'BOTTOM',
    style: 'CASUAL',
    season: ['ALL_SEASON'],
    isFavorite: true,
  },
  {
    file: 'blue-evening-heels.jpg',
    name: 'Blue evening heels',
    category: 'FOOTWEAR',
    style: 'FORMAL',
    season: ['ALL_SEASON'],
    isFavorite: false,
  },
  {
    file: 'brown-flat-cap.jpg',
    name: 'Brown flat cap',
    category: 'ACCESSORY',
    style: 'VINTAGE',
    season: ['AUTUMN', 'WINTER'],
    isFavorite: false,
  },
];

/** @type {readonly { name: string, occasion: string, garments: string[], wornToday: boolean }[]} */
const OUTFITS = [
  {
    name: 'Office day',
    occasion: 'WORK',
    garments: ['Grey embroidered shirt', 'Blue denim trousers', 'Blue evening heels'],
    wornToday: true,
  },
  {
    name: 'Weekend market',
    occasion: 'CASUAL_OUTING',
    garments: ['Blue check shirt', 'Brown work jeans', 'Brown flat cap'],
    wornToday: false,
  },
];

/**
 * @typedef {{ title: string, inDays: number, startsAt: string, hours: number, occasion: string, location: string,
 *   isIndoor: boolean, dressCode?: string, latitude?: number, longitude?: number }} DemoEvent
 * @type {readonly DemoEvent[]}
 */
const EVENTS = [
  {
    title: 'Team presentation',
    inDays: 1,
    startsAt: '09:30',
    hours: 2,
    occasion: 'WORK',
    location: 'Colombo 03',
    isIndoor: true,
    dressCode: 'Smart casual',
  },
  {
    title: "Friend's wedding",
    inDays: 4,
    startsAt: '18:00',
    hours: 5,
    occasion: 'WEDDING',
    location: 'Galle Face, Colombo',
    isIndoor: false,
    dressCode: 'Formal',
    latitude: 6.9271,
    longitude: 79.8437,
  },
  {
    title: 'Weekend hike',
    inDays: 6,
    startsAt: '06:30',
    hours: 4,
    occasion: 'SPORTS',
    location: 'Ella',
    isIndoor: false,
  },
];

/** Made-up measurements in centimetres (weight in kg). Never use a real person's. */
const MEASUREMENTS = {
  height: 165,
  weight: 58,
  chest: 86,
  waist: 70,
  hips: 94,
  shoulderWidth: 38,
  armLength: 56,
  inseam: 76,
};

/** @type {readonly { file: string, fields: Record<string, string>, sizes: string[] }[]} */
const CATALOG = [
  {
    file: 'teal-puffer-coat.jpg',
    fields: {
      name: 'Teal puffer coat',
      description: 'A long quilted coat for cool hill-country evenings.',
      category: 'OUTERWEAR',
      style: 'STREETWEAR',
      price: '24500.00',
      currency: 'LKR',
      productUrl: 'https://example.com/products/teal-puffer-coat',
      primaryColor: 'teal',
      estimatedDeliveryDays: '5',
    },
    sizes: ['S', 'M', 'L'],
  },
  {
    file: 'navy-woven-belt.jpg',
    fields: {
      name: 'Navy woven belt',
      description: 'A stretch woven belt with a leather tip.',
      category: 'ACCESSORY',
      style: 'CASUAL',
      price: '4900.00',
      currency: 'LKR',
      productUrl: 'https://example.com/products/navy-woven-belt',
      primaryColor: 'navy',
      estimatedDeliveryDays: '3',
    },
    sizes: ['M', 'L'],
  },
];

class DemoFailure extends Error {}

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  throw new DemoFailure(message);
}

/** @param {string} message */
function step(message) {
  console.log(`- ${message}`);
}

/**
 * @template T
 * @typedef {{ status: number, body: { data: T, error?: { code?: string } } | undefined }} ApiResult
 */

/**
 * @template T
 * @param {string} method
 * @param {string} apiPath a path under /api/v1
 * @param {{ token?: string, json?: unknown, form?: FormData }} [options]
 * @returns {Promise<ApiResult<T>>}
 */
async function request(method, apiPath, options = {}) {
  /** @type {Record<string, string>} */
  const headers = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  /** @type {string | FormData | undefined} */
  let body = options.form;
  if (options.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  const url = `${API_URL}/api/v1${apiPath}`;
  const response = await fetch(url, { method, headers, body }).catch(
    (/** @type {unknown} */ error) =>
      fail(`cannot reach ${url}: ${error instanceof Error ? error.message : 'unknown error'}`),
  );
  const text = await response.text();
  try {
    return { status: response.status, body: text ? JSON.parse(text) : undefined };
  } catch {
    return { status: response.status, body: undefined };
  }
}

/**
 * @template T
 * @param {ApiResult<T>} result
 * @param {number[]} expected
 * @param {string} what
 * @returns {T}
 */
function expectData(result, expected, what) {
  if (!expected.includes(result.status) || !result.body) {
    return fail(`${what}: expected HTTP ${expected.join(' or ')}, got ${answer(result)}`);
  }
  return result.body.data;
}

/**
 * The status and the API's error code, with a hint for server errors. Never the body: it can hold a token.
 * @param {ApiResult<unknown>} result
 */
function answer(result) {
  const code = result.body?.error?.code;
  const hint = result.status >= 500 ? ' (look at: pnpm rig:logs)' : '';
  return `${result.status}${code ? ` ${code}` : ''}${hint}`;
}

/**
 * Polls until `probe` returns a value, or fails after the step timeout. No fixed waits.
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
    if (Date.now() >= deadline)
      fail(`timed out after ${STEP_TIMEOUT_MS / 1000} s waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

/** The demo password is public, so the script only talks to an API on this machine. */
function refuseRemoteApi() {
  const host = new URL(API_URL).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    fail(
      `refusing ${API_URL}: the demo accounts use a public password, so only a rig on this machine is allowed`,
    );
  }
}

async function waitUntilReady() {
  await until('the API to report ready (is the rig up? run pnpm rig:up)', async () => {
    const response = await fetch(`${API_URL}/health/ready`).catch(() => undefined);
    return response?.ok ? true : undefined;
  });
}

/**
 * Signs the person in, registering them first when the address is new.
 * @param {Person} person
 * @returns {Promise<string>} an access token
 */
async function signIn(person) {
  /** @type {ApiResult<{ accessToken: string }>} */
  const registered = await request('POST', '/auth/register', {
    json: { ...person, password: DEMO_PASSWORD },
  });
  if (registered.status === 201 && registered.body) {
    step(`${person.email}: account created`);
    return registered.body.data.accessToken;
  }
  if (registered.status !== 409) {
    fail(`register ${person.email}: expected HTTP 201 or 409, got ${answer(registered)}`);
  }
  /** @type {ApiResult<{ accessToken: string }>} */
  const login = await request('POST', '/auth/login', {
    json: { email: person.email, password: DEMO_PASSWORD },
  });
  if (login.status === 401) {
    fail(
      `${person.email} exists with another password; wipe the rig (pnpm rig:down -v) or use another address`,
    );
  }
  step(`${person.email}: signed in to the existing account`);
  return expectData(login, [200], `sign in ${person.email}`).accessToken;
}

/**
 * The newest verification token the API logged for `email`, or undefined. The rig's API logs the link instead of
 * mailing it (LoggerEmailService); in its JSON log the link sits in the message.
 * @param {string} email
 * @returns {Promise<string | undefined>}
 */
async function loggedVerificationToken(email) {
  const { stdout } = await promisify(execFile)(
    'docker',
    [...COMPOSE, 'logs', 'api', '--no-color', '--no-log-prefix'],
    { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 },
  ).catch(() =>
    fail(
      'cannot read the API log (is Docker running, and was the rig started from this checkout?)',
    ),
  );
  const marker = `verification link for ${email}: `;
  /** @type {string | undefined} */
  let token;
  for (const line of stdout.split('\n')) {
    const at = line.indexOf(marker);
    if (at === -1) continue;
    const link = line.slice(at + marker.length).match(/^[^\s"\\]+/)?.[0];
    if (link) token = new URL(link).searchParams.get('token') ?? token;
  }
  return token;
}

/**
 * Confirms the address the way a person would: with the token from the verification link. Vendor sign-up needs it.
 * @param {Person} person
 * @param {string} token
 */
async function ensureVerified(person, token) {
  /** @type {ApiResult<{ isVerified: boolean }>} */
  const me = await request('GET', '/users/me', { token });
  if (expectData(me, [200], 'read profile').isVerified) return;
  let verificationToken = await loggedVerificationToken(person.email);
  if (!verificationToken) {
    expectData(
      await request('POST', '/auth/resend-verification', { token }),
      [200],
      'resend verification',
    );
    verificationToken = await until('the verification link in the API log', () =>
      loggedVerificationToken(person.email),
    );
  }
  const verified = await request('POST', '/auth/verify-email', {
    json: { email: person.email, token: verificationToken },
  });
  if (verified.status !== 200)
    fail(`verify ${person.email}: expected HTTP 200, got ${answer(verified)}`);
  step(`${person.email}: email address verified`);
}

/**
 * @template T
 * @param {string} token
 * @param {string} apiPath
 * @returns {Promise<T[]>} every row of a paged list (at most 100, plenty for the demo)
 */
async function listAll(token, apiPath) {
  const separator = apiPath.includes('?') ? '&' : '?';
  /** @type {ApiResult<T[]>} */
  const result = await request('GET', `${apiPath}${separator}pageSize=100`, { token });
  return expectData(result, [200], `list ${apiPath}`);
}

/** @param {string} file */
async function photo(file) {
  const bytes = await readFile(path.join(PHOTO_DIR, file));
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

/**
 * @typedef {{ id: string, name: string | null, status: string }} Garment
 * @param {string} token
 * @param {string} id
 * @returns {Promise<Garment>}
 */
async function waitForGarment(token, id) {
  return until(`garment ${id} to finish processing`, async () => {
    /** @type {ApiResult<Garment>} */
    const result = await request('GET', `/wardrobe/garments/${id}`, { token });
    const garment = expectData(result, [200], 'read garment');
    return garment.status === 'READY' || garment.status === 'FAILED' ? garment : undefined;
  });
}

/**
 * Uploads the garments that are missing (at most five processing at once), waits for the real worker, then sets
 * the details a person would confirm, so the demo looks the same on every machine.
 * @param {string} token
 * @returns {Promise<Map<string, string>>} garment id by name
 */
async function seedWardrobe(token) {
  /** @type {Garment[]} */
  const existing = await listAll(token, '/wardrobe/garments');
  const ids = new Map(existing.flatMap((g) => (g.name ? [[g.name, g.id]] : [])));
  const missing = WARDROBE.filter((item) => !ids.has(item.name));
  for (let start = 0; start < missing.length; start += MAX_PROCESSING) {
    const batch = missing.slice(start, start + MAX_PROCESSING);
    const batchStartedAt = performance.now();
    const uploaded = [];
    for (const item of batch) {
      const form = new FormData();
      form.set('name', item.name);
      form.set('image', await photo(item.file), item.file);
      /** @type {ApiResult<Garment>} */
      const result = await request('POST', '/wardrobe/garments', { token, form });
      uploaded.push({ item, garment: expectData(result, [202], `upload ${item.name}`) });
    }
    for (const { item, garment } of uploaded) {
      const done = await waitForGarment(token, garment.id);
      if (done.status !== 'READY')
        fail(`${item.name} ended ${done.status} (look at: pnpm rig:logs)`);
      ids.set(item.name, garment.id);
    }
    const seconds = ((performance.now() - batchStartedAt) / 1000).toFixed(1);
    step(`${batch.map((i) => i.name).join(', ')}: processed by the worker in ${seconds} s`);
  }
  for (const item of WARDROBE) {
    const id = ids.get(item.name) ?? fail(`${item.name} is missing`);
    const { category, style, season, isFavorite } = item;
    const result = await request('PATCH', `/wardrobe/garments/${id}`, {
      token,
      json: { category, style, season, isFavorite },
    });
    expectData(result, [200], `confirm ${item.name}`);
  }
  step(`wardrobe: ${WARDROBE.length} garments (${missing.length} new), details confirmed`);
  return ids;
}

/**
 * Creates the outfits that are missing. An outfit whose garments changed (deleting a garment takes it out of every
 * outfit, and there is no route to put it back) is deleted and made again.
 * @param {string} token
 * @param {Map<string, string>} garmentIds
 */
async function seedOutfits(token, garmentIds) {
  /** @type {{ id: string, name: string | null, items: { garment: { id: string } | null }[] }[]} */
  const existing = await listAll(token, '/outfits');
  for (const outfit of OUTFITS) {
    const ids = outfit.garments.map((name) => garmentIds.get(name) ?? fail(`${name} is missing`));
    const found = existing.find((o) => o.name === outfit.name);
    let id = found?.id;
    const held = new Set(found?.items.flatMap((item) => (item.garment ? [item.garment.id] : [])));
    if (found && (held.size !== ids.length || ids.some((garmentId) => !held.has(garmentId)))) {
      const removed = await request('DELETE', `/outfits/${found.id}`, { token });
      if (removed.status !== 204) fail(`replace outfit ${outfit.name}: got ${answer(removed)}`);
      step(`${outfit.name}: its garments had changed, so it is made again`);
      id = undefined;
    }
    if (!id) {
      /** @type {ApiResult<{ id: string }>} */
      const created = await request('POST', '/outfits', {
        token,
        json: { name: outfit.name, occasion: outfit.occasion, garmentIds: ids },
      });
      id = expectData(created, [201], `create outfit ${outfit.name}`).id;
    }
    if (outfit.wornToday) {
      // 201 for a new wear, 200 when it was already marked today: either way it is worn once today.
      expectData(
        await request('POST', `/outfits/${id}/wear`, { token, json: { rating: 5 } }),
        [200, 201],
        'wear',
      );
    }
  }
  step(`outfits: ${OUTFITS.map((o) => o.name).join(', ')} (Office day worn today)`);
}

/**
 * `YYYY-MM-DD` in Sri Lanka, `days` after today.
 * @param {number} days
 */
function localDate(days) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());
  const [year, month, day] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** @param {string} token */
async function seedEvents(token) {
  /** @type {{ title: string }[]} */
  const upcoming = await listAll(token, '/calendar/events');
  let added = 0;
  for (const event of EVENTS) {
    if (upcoming.some((e) => e.title === event.title)) continue;
    const { inDays, startsAt, hours, ...fields } = event;
    const start = `${localDate(inDays)}T${startsAt}:00${UTC_OFFSET}`;
    const end = new Date(new Date(start).getTime() + hours * 3_600_000).toISOString();
    const result = await request('POST', '/calendar/events', {
      token,
      json: { ...fields, startAt: start, endAt: end, timezone: TIMEZONE },
    });
    expectData(result, [201], `create event ${event.title}`);
    added += 1;
  }
  step(`calendar: ${EVENTS.length} upcoming events (${added} new)`);
}

/**
 * Style preferences, consent, measurements, then an avatar from those measurements by the real worker.
 * @param {string} token
 */
async function seedProfileAndAvatar(token) {
  const preferences = await request('PUT', '/users/me/preferences', {
    token,
    json: { preferredStyles: ['SMART_CASUAL', 'CASUAL'] },
  });
  expectData(preferences, [200], 'save style preferences');
  expectData(
    await request('PUT', '/users/me/consents/body-data', { token, json: { granted: true } }),
    [200],
    'grant body-data consent',
  );
  expectData(
    await request('PUT', '/users/me/body-metrics', { token, json: MEASUREMENTS }),
    [200],
    'save measurements',
  );
  /** @type {ApiResult<{ status: string }>} */
  const current = await request('GET', '/avatar', { token });
  if (current.status === 200 && current.body?.data.status === 'READY') {
    step('avatar: already READY');
    return;
  }
  expectData(await request('POST', '/avatar', { token, json: {} }), [202], 'request the avatar');
  const startedAt = performance.now();
  const avatar = await until('the avatar to be generated', async () => {
    /** @type {ApiResult<{ status: string }>} */
    const result = await request('GET', '/avatar', { token });
    const status = expectData(result, [200], 'read avatar').status;
    return status === 'READY' || status === 'FAILED' ? status : undefined;
  });
  if (avatar !== 'READY') fail(`the avatar ended ${avatar} (look at: pnpm rig:logs)`);
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
  step(`avatar: generated by the worker from the saved measurements in ${seconds} s`);
}

/** @param {string} token */
async function seedVendor(token) {
  const vendor = await request('GET', '/vendors/me', { token });
  if (vendor.status === 403) {
    expectData(
      await request('POST', '/vendors/register', { token, json: VENDOR }),
      [201],
      'register vendor',
    );
    step(`vendor: ${VENDOR.name} registered`);
  } else {
    expectData(vendor, [200], 'read vendor');
  }
  /** @type {{ name: string }[]} */
  const items = await listAll(token, '/vendors/me/catalog');
  let added = 0;
  for (const item of CATALOG) {
    if (items.some((i) => i.name === item.fields.name)) continue;
    const form = new FormData();
    for (const [key, value] of Object.entries(item.fields)) form.set(key, value);
    for (const size of item.sizes) form.append('availableSizes', size);
    form.set('image', await photo(item.file), item.file);
    expectData(
      await request('POST', '/vendors/me/catalog', { token, form }),
      [201],
      `add ${item.fields.name}`,
    );
    added += 1;
  }
  step(`vendor catalog: ${CATALOG.length} items (${added} new)`);
}

async function run() {
  refuseRemoteApi();
  step(`waiting for the API at ${API_URL}`);
  await waitUntilReady();

  const shopper = await signIn(SHOPPER);
  await ensureVerified(SHOPPER, shopper);
  const garmentIds = await seedWardrobe(shopper);
  await seedOutfits(shopper, garmentIds);
  await seedEvents(shopper);
  await seedProfileAndAvatar(shopper);

  const vendorOwner = await signIn(VENDOR_OWNER);
  await ensureVerified(VENDOR_OWNER, vendorOwner);
  await seedVendor(vendorOwner);

  console.log(`\nDemo data is ready on ${API_URL} (password for both: ${DEMO_PASSWORD})`);
  console.log(`  Shopper, mobile app: ${SHOPPER.email}`);
  console.log(`  Vendor, web portal:  ${VENDOR_OWNER.email}`);
}

run().catch((/** @type {unknown} */ error) => {
  if (error instanceof DemoFailure) {
    console.error(`demo seed failed: ${error.message}`);
  } else {
    console.error('demo seed failed with an unexpected error:', error);
  }
  process.exit(1);
});
