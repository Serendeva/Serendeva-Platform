// k6 script behind `pnpm qa:load` (scripts/qa/load-test.sh). Measures the API of the local rig against the
// p95 latency budgets of AGENTS/OPERATIONS_AND_RELIABILITY.md section 1 (BL-065).
//
// What it can and cannot say:
// - The API throttles every client to 100 requests a minute (and the auth routes to 5), and the rig sees one
//   client, so this cannot push the API past about 1.5 requests a second. It measures latency at the traffic
//   the throttle allows, not capacity. A throttled answer (429) fails the run, which keeps the rate honest.
// - The account is created and filled by load-test.sh before k6 starts (QA_EMAIL, QA_PASSWORD, QA_ACCESS_TOKEN):
//   a wardrobe of READY garments, so the wardrobe list answers a full page instead of an empty one. The other
//   lists (outfits, jobs) are still empty.
// - Uploads, job enqueueing and queue wait are measured by `pnpm qa:queue-wait` (see docs/QA_TOOLS.md).
import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail } from 'k6';

const API = __ENV.API_URL;
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const WARDROBE_PATH = '/api/v1/wardrobe/garments';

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
    // The one list that holds data (seeded by load-test.sh), on its own, so it is not averaged with two empty ones.
    [`http_req_duration{name:${WARDROBE_PATH}}`]: ['p(95)<250'],
    // Every request must be answered 200 (a 429 means the rate was too high, a 5xx means a bug).
    checks: ['rate==1'],
  },
  // Do not print every metric of every tag in the summary.
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

const READS = [
  { budget: 'simple_read', path: '/api/v1/users/me' },
  { budget: 'simple_read', path: '/api/v1/users/me/preferences' },
  { budget: 'list_read', path: WARDROBE_PATH },
  { budget: 'list_read', path: '/api/v1/outfits' },
  { budget: 'list_read', path: '/api/v1/jobs' },
];

export function setup() {
  const { QA_EMAIL: email, QA_PASSWORD: password, QA_ACCESS_TOKEN: accessToken } = __ENV;
  if (!email || !password || !accessToken) {
    fail(
      'QA_EMAIL, QA_PASSWORD and QA_ACCESS_TOKEN are set by scripts/qa/load-test.sh: run `pnpm qa:load`',
    );
  }
  return { email, password, accessToken };
}

export function reads(data) {
  // Round robin, so every route gets the same share.
  const read = READS[exec.scenario.iterationInTest % READS.length];
  const res = http.get(`${API}${read.path}`, {
    headers: { Authorization: `Bearer ${data.accessToken}` },
    tags: { budget: read.budget, name: read.path },
  });
  check(res, { [`${read.path} answers 200`]: (r) => r.status === 200 });
  // The wardrobe was seeded: an empty page would mean the numbers measure nothing.
  if (read.path === WARDROBE_PATH) {
    check(res, {
      'the wardrobe list returns garments': (r) => {
        const { data } = r.json();
        return Array.isArray(data) && data.length > 0;
      },
    });
  }
}

export function signIn(data) {
  const res = http.post(
    `${API}/api/v1/auth/login`,
    JSON.stringify({ email: data.email, password: data.password }),
    { headers: JSON_HEADERS, tags: { budget: 'auth', name: '/api/v1/auth/login' } },
  );
  check(res, { 'login answers 200': (r) => r.status === 200 });
}
