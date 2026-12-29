# QA tools

Free tools that test the platform beyond unit tests, set up so that a new team member needs only Docker. Every
tool runs in a pinned Docker image, from one `pnpm` command, on this machine. Nothing here costs money, and
nothing here sends traffic to a deployed host.

GitHub Actions stays the CI. These tools are what it (and you) run. The repositories became public on
2026-12-09, so Actions minutes are free; until then the free private-repository plan had 2000 a month and
the heavy tools were kept local. The secret scan runs in CI now, as its own job; the tools that need the rig
(fuzz, load) still run locally, and CI jobs for them come in a later pull request (see "CI" below).

## Set up (new team member)

1. Install Docker (Docker Desktop on macOS, Docker Engine on Linux) and start it. On Windows use WSL 2 with
   Docker Desktop's WSL integration: the scripts are bash and the rig needs `openssl`.
2. `pnpm install` at the repository root.
3. For the tools that need the running stack, check out `Serendeva-AI` next to this repository and run
   `pnpm rig:up` once (see `docs/DEPLOYMENT.md`, "Local rig"). `pnpm rig:down` stops it.

Besides Docker, `qa:api-fuzz` uses `curl`, `openssl` and Node (which the repository needs anyway). Nothing
else is installed on your machine: each tool is a Docker image that `docker run` downloads the first
time (25 to 170 MB).

## The tools

| Command | Tool (licence) | What it finds | Needs the rig | In CI |
|---|---|---|---|---|
| `pnpm qa:secrets` | gitleaks (MIT) | A password, key or token committed to git, anywhere in history | no | yes, in the `changes` job of `ci.yml` |
| `pnpm qa:api-fuzz [cases] [vendor]` | Schemathesis (MIT) | Routes that answer 5xx to unexpected input, found by generating requests from the OpenAPI document (`/docs-json`) | yes | not yet (local only) |
| `pnpm qa:coverage` | V8 coverage in Vitest (MIT), Jest's built-in coverage | Code that no test runs, per app, as a text summary and an HTML report in `<app>/coverage/` | API tests need Postgres and Redis, like `pnpm test` | no (local only) |
| `pnpm qa:load` | k6 (AGPL-3.0, only run, not shipped) | A p95 latency budget of `AGENTS/OPERATIONS_AND_RELIABILITY.md` section 1 that the API misses | yes | no (local only) |
| `pnpm qa:queue-wait [bursts] [jobs]` | `rig:smoke` plus SQL on the rig database | An `outfit:recommend` job that waits 30 s or more in the queue or takes 30 s or more in the worker; a garment upload that answers in 1.5 s or more; a job enqueue that answers in 300 ms or more | yes | no (local only) |

Written, not run on a device yet: Maestro journeys for the mobile app (`apps/mobile/.maestro/`, how to run them in
`apps/mobile/README.md`). Deliberately left out for now: OWASP ZAP (the image is 1.1 GB and the disk is
tight). CodeQL is switched on for both repositories (free now that they are public, set up 2026-12-15).

### Secrets: `pnpm qa:secrets`

Scans every commit and prints each finding with the secret redacted. It exits 1 on a finding. A finding that
was read and is not a secret (a made-up key in a test) is added to `.gitleaksignore` by its fingerprint, one
line each, with a comment saying why. Never allow a whole path or rule: that would hide a real secret in the
same file. `pnpm qa:secrets origin/develop..HEAD` scans only what a branch adds, which is what CI does.

It works in a linked git worktree too (the main repository's `.git` directory is mounted at its own path), and a
scan of the whole history that reads no commit fails instead of passing: "0 commits scanned" proves nothing.

If it finds a real secret: the secret is already public to everyone with repo access, so **rotate it first**,
then remove it from the code. Deleting the line does not remove it from history.

### API fuzzing: `pnpm qa:api-fuzz`

Reads the API's OpenAPI document from the rig, registers one throwaway account, and sends generated valid,
invalid and hostile requests to every route (30 cases per route by default, about 20 seconds). It reports the
requests that made the API answer 5xx, each with a `curl` line that reproduces it. A fixed seed makes a run
repeatable; `QA_FUZZ_SEED=7 pnpm qa:api-fuzz` tries a different sequence.

`pnpm qa:api-fuzz 30 vendor` runs as a vendor admin instead of a consumer: it marks the throwaway account's email
verified in the rig database (the rig sends no mail, and the e2e tests do the same), registers a vendor, and
fuzzes with that token. Run both, because each account is refused on the other's routes.

- The target is always the rig. The script takes no URL on purpose: a fuzzer is an attack tool and must never
  be pointed at a deployed host.
- It leaves out the calls that would end its own session (delete account, sign out, change password) and the
  Google Calendar sync start (the rig has no Google credentials, so it always answers its documented 503).
- `pnpm rig:down -v` wipes the account and everything the run created.

What it does **not** reach, so do not read a clean run as "no bugs":
- Routes with a per-minute throttle (about 14, mostly `auth/*` and `avatar`) answer 429 after a few requests,
  so the logic behind them is tested only a little. The throttles are a security control and are not relaxed
  for tests.
- Routes that take an id (`/outfits/{id}` and the like) mostly answer 404: no data exists for them. The
  API's own e2e specs cover those.
- A consumer run gets `403` on the four vendor operations that need a role; the `vendor` run reaches them. A
  vendor run still gets mostly `429` on `POST /vendors/register`, `POST /vendors/me/api-keys` (5 an hour),
  `POST /vendors/me/catalog` and `PUT /vendors/me/catalog/{id}` (writes, throttled), so those four are tested
  only a little. `POST /auth/refresh` is never reached by either: it needs the refresh cookie.
- It checks for server errors only. It does not judge whether a 4xx answer is the right one.

### Coverage: `pnpm qa:coverage`

Runs each app's tests with coverage on (`test:coverage` in `apps/api`, `apps/web` and `apps/mobile`) and prints
a summary; open `<app>/coverage/index.html` for the per-file view. Files that no test loads are counted too,
so the report shows what is untested, not only what is tested badly. One app: `pnpm --filter @serendeva/web
test:coverage`. It is a map of gaps, not a goal: a line that runs is not a line whose behaviour is checked, and
there is no threshold yet. It is not in CI, because coverage makes the test jobs slower and the minutes are
the limit.

- `apps/web` measures the Vitest unit tests only; the Playwright journeys and `routes.e2e.mjs` run a real server
  and are not counted.
- `apps/api` includes the e2e specs, so it needs the Postgres and Redis that `pnpm test` needs.

### Latency budgets: `pnpm qa:load`

Registers one throwaway account, writes 100 READY garments for it straight into the rig database, then runs
k6 for about two minutes: 80 read requests a minute spread over five routes, plus four sign-ins. It exits 1
when a p95 budget is missed (sign-in 250 ms, simple reads 150 ms, list reads 250 ms, and the wardrobe list on
its own, 250 ms), when any request is not a `200`, or when the wardrobe list comes back empty. Run it with nothing else busy on the machine:
a build or a test run slows the answers and shows up as a miss. k6 is told not to send its usage report.

What it can and cannot say:
- The API allows one client 100 requests a minute (the sign-in route 5), and the rig sees one client. So the
  test cannot push the API past about 1.5 requests a second: it measures latency at the traffic the throttle
  allows, not capacity or a breaking point. A `429` fails the run, which keeps the rate honest.
- The wardrobe holds 100 garments (every read checks that the list returns garments), but the outfits and
  jobs lists are still empty, so the "list reads" line mixes one full list with two empty ones. The wardrobe
  list has its own line. The garment rows are written by SQL, so no object exists behind their keys; the list
  only signs their URLs, which is local crypto, so it costs what a real list costs without the object store.
- Uploads, job enqueueing and queue wait are measured by `pnpm qa:queue-wait`, below.
- The real-server numbers wait for a server (BL-063); these are a local baseline.

### Queue wait: `pnpm qa:queue-wait`

Starts bursts of `pnpm rig:smoke` runs (3 bursts of 3 by default, one burst a minute, about three minutes).
Each run is a new account, two garments and one daily-suggestions request, so each leaves one
`outfit:recommend` job, and the three jobs of a burst start together. When the bursts are over, it reads
`queuedAt`, `startedAt` and `completedAt` of those jobs from the rig database, so polling by a client does not
add to the numbers, and prints the median, p95 and maximum of the queue wait and of the worker's processing
time. It exits 1 when either p95 reaches 30 s: the queue-wait budget (`AGENTS/OPERATIONS_AND_RELIABILITY.md`
section 1) and the level at which a slow `outfit:recommend` is an alert.

The same runs time two requests as the smoke client saw them (`RIG_SMOKE_TIMINGS=1` makes `rig:smoke` print a
`smoke-timings` line): each garment upload (`POST /wardrobe/garments`, answered `202`, budget 1.5 s at p95)
and the daily-suggestions request that queues the job (`GET /outfits/suggestions/daily?refresh=true`,
answered `202`, budget 300 ms). These are the API's answer times, which the worker does not change. The command
exits 1 when either p95 reaches its budget.

What it can and cannot say:
- A burst holds at most 3 jobs. The rig sees one client, and the API throttles one client to 5 registrations
  and 10 photo uploads a minute (a smoke run uploads 3); the throttles are not relaxed for tests. So it can show
  three jobs queuing behind one worker, not a backlog.
- The wardrobe has 2 garments, so the processing time is a floor, not the cost of a wardrobe of a hundred.
- The uploaded images are 300 px solid-colour PNGs (a few hundred bytes), not a photo of several MB. The
  budget is for up to 10 MB, so the upload number covers the API's fixed work (the type check, the re-encode
  of a tiny image, the write to the object store, the queue) and not the transfer of a big file. Loopback
  would hide that part anyway.
- The upload sample is 27 requests (3 runs of 3 uploads in 3 bursts) and the enqueue sample is 9, so each p95
  is nearly the maximum. The three runs of a burst start together, so the numbers include a little contention.
- With 9 samples the p95 is almost the maximum. Raise the bursts for a steadier number.
- It measures the `outfit:recommend` worker that the rig builds from the `Serendeva-AI` checkout next to this
  repository, whatever branch that is on. Write the commit next to any number you keep.
- The rig worker now also takes `garment:process` (BL-103), but this command times only `outfit:recommend` in
  the worker. The garment numbers (queue wait and processing, from the same database columns) and how the
  cut-out and category come out on real photos are in "Garment processing on real photos, 2026-12-20" below.
  The other job types (`avatar:generate`, `body:measure`, ...) still have no worker.
- The real-server numbers wait for a server (BL-063).

## What covers what

No tool shows every edge case, so the project layers them. This is the map, with the gaps stated:

| Layer | Covered by | Gap |
|---|---|---|
| Logic, validation, error paths | Vitest in `apps/api` and `apps/web`, Jest in `apps/mobile`, run by CI | Only the cases someone wrote |
| API against real Postgres and Redis | `apps/api/test/*.e2e-spec.ts`, CI job `test-api` | Same |
| Web journeys and accessibility | Playwright and axe, CI job `test-web-e2e` | Two spec files (sign-in, dashboard); catalog, analytics and api-keys to come |
| Contract between this repo and the AI repo | Schema drift checks in CI | Behaviour of the real worker (only `outfit:recommend` exists) |
| Committed secrets | gitleaks | A secret that was never committed |
| Unexpected input to the API | Schemathesis | The limits listed above |
| Mobile screens end to end | Maestro journey 1 (`apps/mobile/.maestro/`, written 2026-12-29, not run on a device yet) | Anything until it has passed on a device |
| Latency at the allowed traffic | k6, `pnpm qa:load` (local baseline, 100-garment wardrobe) | Capacity; real-server numbers |
| Upload and enqueue answer times, queue wait of `outfit:recommend` | `pnpm qa:queue-wait` (local baseline) | Large photos, other job types, a backlog, real-server numbers |
| Native Android code (Kotlin) | A jest drift test; CI does not compile it | Everything on a real phone |

## First run, 2026-12-08

`pnpm qa:secrets` on the 722 commits: 16 findings, all read, all false positives (made-up keys and tokens in
tests, and a sample `Sec-WebSocket-Key` header). They are in `.gitleaksignore`. A fake token planted in a
scratch repository made it exit 1.

`pnpm qa:api-fuzz` (58 of 62 operations, about 3400 generated cases): two real findings. Neither is fixed
by the tooling change; each gets its own pull request:
1. A request with the header `Content-Type: ;` and a `Content-Length` (even `0`) answers `500`. Reproduced
   with curl on `POST /auth/login`, `DELETE /avatar` and `GET /wardrobe/stats`; without a `Content-Length` the
   same header is harmless. The API log for `POST /avatar` shows a `TypeError: argument string is required`
   thrown inside `type-is` and `media-typer`, called by `body-parser`, and the exception filter turns it into
   `500 INTERNAL_ERROR`. 36 routes showed the symptom; the stack was read for one of them.
2. `GET /jobs` and `GET /outfits` answer `500` for a `page` larger than the database can take (`9223372036854775808`).

`pnpm qa:load`, same day, on this machine (Docker Desktop, rig idle): sign-in p95 87 ms and 183 ms in two
runs (budget 250 ms; Argon2id makes it slow on purpose), simple reads p95 6 ms (budget 150 ms), list reads p95
7 ms (budget 250 ms), 125 requests, all `200`. A budget set to 1 ms made it exit 1.

## Queue wait, first run, 2026-12-15

`pnpm qa:queue-wait` (3 bursts of 3 jobs), on this machine: Intel Core i7-13700H (20 threads), 15 GB of memory,
Linux 7.0.0-48, Docker Desktop with engine 29.5.2, rig idle, API image built from `develop` at `c4a8878` and
the worker image from `Serendeva-AI` at `ccd1792` (branch `chore/SEV-0-docker-local-models`, not `develop`):

| `outfit:recommend`, 9 jobs | p50 | p95 | max | Budget |
|---|---|---|---|---|
| Queue wait | 0.00 s | 0.01 s | 0.01 s | under 30 s |
| Worker processing | 0.01 s | 0.01 s | 0.01 s | under 30 s |

Both are far under the budget. The budget's own text says 1 to 5 s for a typical `outfit:recommend`; with two
garments the worker answers in about ten milliseconds, so this run says the queue and the worker add nothing
noticeable at this size, not that a real wardrobe will. A first try with bursts of 4 failed on the upload
throttle (`429`), which is why a burst holds at most 3. With the queue-wait budget set to 0 in a copy, the
script exited 1.

## Budgets with a full wardrobe, uploads and enqueue, 2026-12-20

`pnpm qa:load` and `pnpm qa:queue-wait` (3 bursts of 3), on the same machine as the earlier runs (Intel Core i7-13700H,
15 GB of memory, Linux 7.0.0-48, Docker Desktop with engine 29.5.2, rig idle), API image built from `develop`
at `ce700e2` and the worker image from `Serendeva-AI` at `ccd1792` (branch `chore/SEV-0-docker-local-models`,
not `develop`):

| Request class | n | p50 | p95 | max | Budget (p95) |
|---|---|---|---|---|---|
| Sign-in (`qa:load`) | 4 | 85.3 ms | 109.8 ms | 113.9 ms | 250 ms |
| Simple reads (`qa:load`) | 48 | 12.3 ms | 16.5 ms | 16.9 ms | 150 ms |
| List reads, three routes (`qa:load`) | 72 | 16.5 ms | 46.3 ms | 58.3 ms | 250 ms |
| Wardrobe list alone, 100 garments (`qa:load`) | 24 | 36.9 ms | 53.7 ms | 58.3 ms | 250 ms |
| Garment upload (`qa:queue-wait`) | 27 | 52 ms | 178 ms | 184 ms | 1.5 s |
| Job enqueue (`qa:queue-wait`) | 9 | 45 ms | 99 ms | 99 ms | 300 ms |
| `outfit:recommend` queue wait (`qa:queue-wait`) | 9 | 0.01 s | 0.02 s | 0.02 s | 30 s |
| `outfit:recommend` worker processing (`qa:queue-wait`) | 9 | 0.01 s | 0.02 s | 0.02 s | 30 s |

124 requests of `qa:load`, all `200`; the wardrobe list returned garments every time. The list reads of the
first run, all empty, were p95 7 ms; the wardrobe list with 100 garments is p95 53.7 ms, which is the point of
seeding it, and it is still far under its budget. A first version of the non-empty check read the array length
with a path that k6 does not understand and failed every time; it was fixed before these numbers were taken.
Every number is under its budget by a wide margin on loopback; the uploads are tiny images (see the limits above),
and the real-server numbers wait for a server.

## Garment processing on real photos, 2026-12-20

BL-103's proof, run by hand on the rig (API from `develop` at `c4b789b`, worker from `Serendeva-AI` with the
`garment:process` wiring, FashionCLIP and U2-Netp loaded from the weights volume; same machine as above, Intel
Core i7-13700H, rig idle). Five photographs through `POST /wardrobe/garments`, then `GET /wardrobe/garments/:id`
until `READY`. All five are CC0 on Wikimedia Commons (museum photographs of the Metropolitan Museum of Art and
one phone photo); they are not in git, and no image from this run is committed.

| Photo | Result | Category | Classifier confidence | Cut-out |
|---|---|---|---|---|
| Dress on a mannequin | READY in 1.9 s | `DRESS` | 0.98 | clean; the mannequin's neck and bust stay in |
| Velvet jacket on a mannequin | READY in 1.9 s | `OUTERWEAR` | 0.99 | clean; the mannequin's head and neck stay in |
| Trousers on a stand | READY in 2.4 s | `BOTTOM` | 0.99 | clean; a little of the stand's pole stays at the waist |
| A folded linen cloth (a museum "shirt") | READY in 1.8 s | none | 0.52 | clean (it is flat and plain) |
| Phone photo of a blouse on a hanger, against a door | READY in 1.8 s | `TOP` | 0.99 | usable; the hanger stays in, a soft smear at the lower left |

The platform trusts a category only at confidence 0.6 or more, so the cloth was left without one for a person to
confirm: the designed behaviour. Every result had a thumbnail, and the cut-out and thumbnail were in the assets
bucket. A valid picture with no garment in it (a flat grey square) ends `FAILED` with `BG_REMOVAL_FAILED` and
"The garment could not be separated from its background" in 0.26 s; a corrupt file never gets that far, the API
refuses it at upload.

Worker side, from `processing_jobs` over 14 completed `garment:process` jobs of the session (these five, the smoke
runs' synthetic shirts and earlier runs): queue wait 0.02 s on average, processing 1.49 s on average and 1.91 s at
most, against a 5 to 15 s target and a 60 s alert. The worker container's memory peaked at 1.65 GiB since start
(both models loaded, all jobs run), 1.31 GiB at rest after them: much more than the 971 MB measured for FashionCLIP
alone, which matters for any future server's size. The first `pnpm rig:up` also downloaded the models (606 MB and
4.6 MB) into a Docker volume.

What this does and does not say: the numbers are this CPU with 20 threads, not the 2 vCPU droplet the plan names,
so they will be slower there. Five photos are not the card's 30 (at least 3 in each of the 8 categories): the
categories footwear, accessories, activewear and innerwear were not tried, and no table of misclassifications
exists. Cut-out quality is a visual judgement of five pictures, not a measure. That evaluation is still open under
BL-100 (`scripts/evaluate_garment_classifier.py`).

## CI

- Every pull request, draft or not, and every push to `main` and `develop` runs every job in `ci.yml`. The
  gitleaks scan is the `secrets` job.
- Schedules (`on: schedule`) and `workflow_dispatch` only run from the default branch, `main`. Until `main` is
  promoted, a scheduled workflow does not run at all.
