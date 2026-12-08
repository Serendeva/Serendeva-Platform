// k6 script behind `pnpm qa:load` (scripts/qa/load-test.sh). Measures the API of the local rig against the
// p95 latency budgets of AGENTS/OPERATIONS_AND_RELIABILITY.md section 1 (BL-065).
//
// What it can and cannot say:
// - The API throttles every client to 100 requests a minute (and the auth routes to 5), and the rig sees one
//   client, so this cannot push the API past about 1.5 requests a second. It measures latency at the traffic
//   the throttle allows, not capacity. A throttled answer (429) fails the run, which keeps the rate honest.
// - The account is new, so its lists are empty: the list numbers are a floor, not what a full wardrobe costs.
// - Uploads, job enqueueing and queue wait are not measured here (see docs/QA_TOOLS.md).
import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail } from 'k6';

const API = __ENV.API_URL;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

// Requests a minute for the read scenario. Under the global 100 a minute, with room for the four sign-ins
// and the registration below.
const READS_PER_MINUTE = 80;
const SIGN_INS = 4; // the login route allows 5 a minute

export const options = {
  scenarios: {
    reads: {
      executor: 'constant-arrival-rate',
      exec: 'reads',
      rate: READS_PER_MINUTE,
      timeUnit: '1m',
      duration: '90s',
      preAllocatedVUs: 2,
      maxVUs: 4,
    },
    signIns: { executor: 'shared-iterations', exec: 'signIn', vus: 1, iterations: SIGN_INS },
  },
  thresholds: {
    // The budgets, as p95 in milliseconds.
    'http_req_duration{budget:auth}': ['p(95)<250'],
    'http_req_duration{budget:simple_read}': ['p(95)<150'],
    'http_req_duration{budget:list_read}': ['p(95)<250'],
    // Every request must be answered 200 (a 429 means the rate was too high, a 5xx means a bug).
    checks: ['rate==1'],
  },
  // Do not print every metric of every tag in the summary.
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

const READS = [
  { budget: 'simple_read', path: '/api/v1/users/me' },
  { budget: 'simple_read', path: '/api/v1/users/me/preferences' },
  { budget: 'list_read', path: '/api/v1/wardrobe/garments' },
  { budget: 'list_read', path: '/api/v1/outfits' },
  { budget: 'list_read', path: '/api/v1/jobs' },
];

export function setup() {
  const credentials = {
    email: `qa-load-${Date.now()}@example.test`,
    password: `Qa-${Math.random().toString(36).slice(2)}-aA1`,
  };
  const res = http.post(
    `${API}/api/v1/auth/register`,
    JSON.stringify({ ...credentials, firstName: 'Qa', lastName: 'Load' }),
    { headers: JSON_HEADERS, tags: { budget: 'setup' } },
  );
  if (res.status !== 201) fail(`could not register the throwaway account: HTTP ${res.status}`);
  return { ...credentials, accessToken: res.json('data.accessToken') };
}

export function reads(data) {
  // Round robin, so every route gets the same share.
  const read = READS[exec.scenario.iterationInTest % READS.length];
  const res = http.get(`${API}${read.path}`, {
    headers: { Authorization: `Bearer ${data.accessToken}` },
    tags: { budget: read.budget, name: read.path },
  });
  check(res, { [`${read.path} answers 200`]: (r) => r.status === 200 });
}

export function signIn(data) {
  const res = http.post(
    `${API}/api/v1/auth/login`,
    JSON.stringify({ email: data.email, password: data.password }),
    { headers: JSON_HEADERS, tags: { budget: 'auth', name: '/api/v1/auth/login' } },
  );
  check(res, { 'login answers 200': (r) => r.status === 200 });
}
