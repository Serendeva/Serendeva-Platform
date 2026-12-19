# Séréndeva — Operations & Reliability

> How the system stays observable, fast, and recoverable in production: latency budgets, health checks, correlation/logging, the job-failure runbook, backpressure, caching, timeouts, provider-specific gotchas (self-hosted PostgreSQL, Upstash), capacity phasing, and disaster recovery. Companion to `SYSTEM_ARCHITECTURE.md` (topology) and `CONTRACTS_AND_EVENTS.md` (message shapes).

---

## 1. Latency Budgets

The SRS's blanket "≤ 300 ms" (NFR-01) is refined into per-class p95 budgets. Measure at the API (Nginx access log + interceptor timing), not the client.

| Request class | p95 budget | Notes |
|---|---|---|
| Auth (login/refresh) | 250 ms | Argon2id dominates (~150 ms by design — do not "optimize" it away) |
| Simple reads (profile, single garment) | 150 ms | |
| List reads (wardrobe page, schedule) | 250 ms | Paginated + cached |
| Uploads (garment photo, ≤10 MB) | 1.5 s | Network-bound; stream to R2, don't buffer twice |
| Job enqueue endpoints | 300 ms | Returns 202 immediately — heavy work is never in-request |
| Signed-URL minting | +10 ms per asset | Pure crypto, no network call |

| Job type | Target duration (CPU worker, MVP) | Alert threshold |
|---|---|---|
| `garment:process` | 5–15 s | > 60 s |
| `body:measure` | 10–30 s | > 120 s |
| `avatar:generate` | 20–60 s | > 180 s |
| `outfit:recommend` | 1–5 s | > 30 s |
| Queue wait (any job) | < 30 s | > 5 min = backlog incident |

**Budget-protecting rules** (already in `AGENT_GUIDELINES.md`, restated because they are the whole game): paginate everything; `select` only needed fields; every external call has a timeout + circuit breaker; anything > ~200 ms of compute goes to a queue.

---

## 2. Health & Readiness

| Endpoint | Host | Checks | Used by |
|---|---|---|---|
| `GET /health` | API | process up (no dependencies) | Docker healthcheck, Nginx upstream |
| `GET /health/ready` | API | Postgres `SELECT 1` (800 ms cap), Redis `PING` (500 ms cap) | Deploy gate — new container only receives traffic when ready |
| `GET /health` | AI worker (FastAPI) | process up + Redis reachable + models loaded | Droplet B healthcheck |

`/health*` is unauthenticated, rate-limited, excluded from Swagger, and returns no version/infra details beyond `{ status: "ok" }` — don't leak topology to scanners. Deep diagnostics live in the admin module behind auth.

---

## 3. Observability

### 3.1 Correlation

- Every request gets a `requestId` (accept inbound `X-Request-Id` from Nginx, else generate cuid). It is: echoed in the response header, included in every log line, embedded in the error envelope (`API_DESIGN.md` §12a), and propagated into job payloads as `traceId` (`CONTRACTS_AND_EVENTS.md` §3.1).
- The AI worker logs the incoming `traceId` on every job → one id follows an upload from HTTP request → queue → worker → callback → WebSocket push. This is the single highest-leverage debugging investment in a two-host system.

### 3.2 Logging

- **Structured JSON in production** (pino via `nestjs-pino`; plain pretty logs in dev). One line per request (method, path, status, durationMs, requestId, userId) + business events at `log` level.
- **Never logged, enforced by a redaction list in the logger config** (not by discipline): passwords, tokens/JWTs, `Authorization` headers, body-metric values, photo bytes/keys under `tmp/body-photos/`, HMAC secrets. Log *that* metrics were updated, never the values.
- Log retention on droplets: 7 days local (Docker `max-size`/`max-file`) — Sentry holds the errors that matter longer.

### 3.3 Error tracking & metrics

| Stage | Tooling |
|---|---|
| MVP | **Sentry** (API wired, see 3.3.1; worker + mobile pending), structured logs, **bull-board** mounted at `/admin/queues` behind `ADMIN` role — queue depth, failures, retries at a glance |
| Early production | Uptime monitor (BetterStack/UptimeRobot) on `/health`; Sentry cron-monitor on nightly sweeps; alert on: queue depth > 100, failed-job rate > 5%/15 min, p95 breach, Upstash daily command count > 80% of budget |
| Stage 2 | Prometheus + Grafana only when someone will actually watch it — dashboards nobody reads are cost, not observability |

#### 3.3.1 Sentry in the API (implemented)

**Enable:** set `SENTRY_DSN` (Compose passes it through; empty = off). With no DSN nothing starts: no client, no network, no process hooks, so dev and tests are unaffected. Also: `SENTRY_ENVIRONMENT` (default `NODE_ENV`), `SENTRY_RELEASE` (optional, for example the git SHA of the images), `SENTRY_TRACES_SAMPLE_RATE` (0..1, default 0 = no performance traces; junk reads as 0). `apps/api/src/instrument.ts` starts it and is the first import of `main.ts`, because Sentry patches modules as they load.

**What is reported (capture policy):** only unexpected errors, from `AllExceptionsFilter`: any non-`HttpException` and any `HttpException` with status >= 500. Never 4xx (validation, auth, 404, 409, 429) and never the `/health` probes (a failing readiness check would flood Sentry). Reporting is wrapped so it can never change the response or throw into the request. Each event carries one tag, `request_id` (pino-http's `req.id`, the same id as the log lines, so an event can be matched to logs) and `user.id` when signed in. **Limit:** pino-http's default id is a per-process counter, so it is not unique across restarts or instances; match on id plus time window and container until a real request-id generator (section 3.1) exists.

**Release health is off:** the SDK's "sessions" (crash-free rate per release) are switched off at both of their sources (the `ProcessSession` integration and the HTTP integration's `sessions` option). Their items carry the client IP address and user agent and are built from the request scope, so they bypass `beforeSend`; CI found this because it has a release (the git SHA) and a laptop does not.

**What is sent:** exception type and scrubbed message, stack frames (file, function, line, and the surrounding source lines), breadcrumbs reduced to category, scrubbed message and (for HTTP) method/URL/status, request method and URL without query values, `Content-Type` and `User-Agent`, `release`, `environment`, runtime and OS name/version, trace ids, `user.id`, `request_id`.

**What is never sent** (`sentry-scrub.ts`, an allow-list, unit-tested per rule): request/response bodies, cookies, all other headers (`Authorization`, `Cookie`, `X-Forwarded-For`...), query-string values (keys are kept), `user` email/IP/username, `extra`, custom contexts, device/culture contexts, hostname, local variables, span data/tags. Strings that survive are scrubbed of JWTs, `Bearer`/`Basic` credentials, `X-Amz-*` signed-URL parameters and every `?a=b` value, emails, 40+ character hex strings, `password`/`token`/`secret`/`signature`/... key-value pairs, body-measurement keys (`height`, `chest`, ...), `tmp/body-photos/` keys, and anything longer than 8192 characters is cut. Depth, circular references and non-JSON values are handled; if scrubbing itself throws, the event is dropped, not sent raw. Logs and metrics are blocked outright.

**Not scrubbed (by design or limit):** server IPs in connection errors (`ECONNREFUSED 10.0.0.5:5432`), file paths and source code in stack frames, error text that holds a secret in a shape no rule knows (a bare 20-character token with no key or scheme before it), SQL text in span descriptions when tracing is on, and the names (not values) of keys. Do not put secrets or personal data in error messages; the scrubber is the second line, not the first.

**Shutdown:** `SentryLifecycle` flushes with `Sentry.close(2000)` on `SIGTERM` (`enableShutdownHooks`), so the failure that restarts a container is still delivered; a no-op without a DSN. Sentry's `OnUncaughtException` integration exits the process after reporting an uncaught exception, as Node would.

---

## 4. Job Lifecycle, Failures & the DLQ Runbook

### 4.1 State machine

```
QUEUED → PROCESSING → COMPLETED
                    ↘ FAILED (after 3 attempts, or immediately when error.retryable === false)
```

- Terminal states are immutable (idempotent transitions — `CONTRACTS_AND_EVENTS.md` §4.3).
- **Stalled jobs** (worker crashed mid-job): BullMQ's stalled-checker re-queues automatically. Every job handler must therefore be **re-runnable**: deterministic output keys (same key overwritten, no duplicates), no non-idempotent side effects before the final result write.
- Jobs the database still shows `QUEUED`/`PROCESSING` long after the alert thresholds (§1) are reconciled against BullMQ itself (as built) by `assets:sweep-orphans`: **every 10 minutes** in a scoped run (`{ only: 'stale-jobs' }`, the stale-job part alone, schedule id `jobs-reconcile`) and again in the nightly full sweep. Finished jobs stay in BullMQ for 24 hours (`removeOnComplete.age`), far longer than a row takes to become a candidate (60 minutes queued, 15 minutes running) plus the interval, so a completion event the API missed (a deploy, a crash, a Redis blip) is repaired instead of ending as `TIMED_OUT`: a job BullMQ still has waiting, delayed or running is left alone (the queue is the buffer while the worker is down, §7), a job BullMQ finished or failed whose live event was missed gets its real result applied, and only a job BullMQ no longer has is marked FAILED with `error.code = "TIMED_OUT"` and the user notified. The DB filter only picks candidates: `PROCESSING` for 15 min, or `QUEUED`/never-seen-starting for 60 min.

### 4.2 Dead-letter handling

BullMQ's failed set (kept 7 days) + the `processing_jobs` table (status FAILED) *is* the DLQ. Runbook:

1. **Alert fires / weekly triage:** open bull-board, group failures by `error.code`.
2. `retryable` infrastructure failures (R2 blip, OOM): fix cause → bulk retry from bull-board (safe: handlers are re-runnable).
3. Non-retryable user-input failures (`LANDMARKS_NOT_FOUND`, …): no requeue — verify the user got a `job:failed` with an actionable message; these are product feedback, not incidents.
4. `CONTRACT_VERSION_MISMATCH`: deployment-order bug — follow the rollout dance in `REPOSITORY_MANAGEMENT.md` §6.3, then requeue.
5. Recurring same-code failures > 1% of a job type → open a `p1` issue; don't silently keep retrying.

### 4.3 Graceful shutdown

- **API:** `app.enableShutdownHooks()`; on SIGTERM stop accepting connections, let in-flight requests finish (10 s cap), close Prisma/Redis.
- **Worker:** on SIGTERM stop claiming new jobs, finish the current one (extend lock while working), then exit. Deploys wait for drain (`deploy-worker.yml`), so a deploy never kills a 60-second avatar job halfway.

---

## 5. Backpressure & Quotas (protect the CPU-only worker)

A single CPU droplet processes jobs serially-ish. Without quotas, one enthusiastic user photographing 200 garments starves everyone. Enforce at enqueue time in the API:

| Quota | Limit (MVP) | On breach |
|---|---|---|
| Active (QUEUED+PROCESSING) `garment:process` per user | 5 | 429 `JOB_QUEUE_LIMIT` — client uploads sequentially |
| Active `body:measure` / `avatar:generate` per user | 1 each | 409 `JOB_ALREADY_ACTIVE` |
| Active `avatar:render-try-on` per user + outfit | 1 (partial unique index) | 409 `JOB_ALREADY_ACTIVE` |
| Active `avatar:render-try-on` per user (all outfits) | 3 (checked + inserted in one Serializable transaction; jittered retry on conflict; persistent conflict → 503, not 429) | 429 `JOB_QUEUE_LIMIT` |
| `avatar:render-try-on` presumed lost after | 15 min running (since BullMQ `active`), or 60 min queued (also covers a start that was never observed) | job failed `TIMED_OUT` and removed from the queue the next time its owner requests a render (any outfit) |
| `outfit:recommend` per user | 20/day | 429 `RATE_LIMIT_EXCEEDED` |
| Garments per user | 500 | 400 `GARMENT_LIMIT_EXCEEDED` |
| Global queue depth (any AI queue) | 500 | Alert + temporarily 503 new enqueues with `Retry-After` |

Quota counters live in Redis (`rl:*`) with the ProcessingJob table as source of truth. Premium tiers later just raise these numbers — build the quota check as a policy lookup from day one.

---

## 6. Caching Strategy (what, where, TTL, invalidation)

| Data | Where | TTL | Invalidation |
|---|---|---|---|
| Wardrobe list pages | Redis `cache:wardrobe:*` | 5 min | Delete namespace on any garment create/update/delete for that user |
| Daily suggestions | Redis `cache:suggestions:*` | until user-local midnight | Delete on wardrobe change or new recommendation run |
| Weather (per ~1 km cell, whole forecast) | Redis `cache:weather:*` | fresh until MET Norway's `Expires` (10 min if absent), kept 6 h | Revalidated with `If-Modified-Since`; MET Norway asks that identical requests are not repeated sooner |
| Signed asset URLs | **client-side only** (TanStack Query, `staleTime` 45 min < 60 min expiry) | — | Never cache signed URLs in Redis or the DB |
| Vendor catalog reads (Stage 2) | Redis | 10 min | On catalog mutation |
| Static/marketing assets | Cloudflare CDN in front of R2 `public/` | long, immutable filenames | Deploy-time cache-bust |

Cache-aside pattern only (read → miss → fill). No write-through complexity at this scale. Every cache entry has a TTL (Upstash cost rule, `CONTRACTS_AND_EVENTS.md` §7).

---

## 7. Timeouts & Circuit Breakers

| Call | Timeout | Breaker (opossum) | Degradation when open |
|---|---|---|---|
| MET Norway (weather) | 3 s | 50% errors / 30 s window | Recommend without weather context (flag `weather: null`); a stored forecast is used first when there is one |
| Google Calendar | 5 s | same | Serve app-local events only, banner "Google sync unavailable" |
| R2 (per op) | 10 s (30 s uploads) | none — retry ×2 jittered | Fail the request; assets are core |
| Postgres query | 8 s statement timeout | none | Error — investigate, don't mask |
| Global HTTP interceptor | 30 s (upload routes exempt) | — | 504 |

Graceful-degradation principle (SRS NFR-08): an AI/worker outage must never break auth, wardrobe CRUD, or calendar CRUD. Uploads still accept and queue (status honestly `QUEUED`, ETA "delayed") even when Droplet B is down — the queue *is* the buffer; that's why it exists.

---

## 8. Provider-Specific Gotchas (decided here, not rediscovered in prod)

### 8.1 PostgreSQL (self-hosted)
- **Runs in Docker** — a local Postgres for dev, a container on Droplet A for prod. We dropped Neon for now; its free-tier cold starts silently violated the §1 budgets. Pin the major version; run it with a **persistent named volume** and back it up (§10) — an anonymous volume drops the whole database on container recreate.
- **One connection string:** with no external pooler, a single `DATABASE_URL` serves both the app and `prisma migrate`. Introduce `DIRECT_URL` only once you put **PgBouncer** (transaction mode) in front of the app — migrations then need the direct connection. Don't add the pooler pre-emptively; a single long-lived API process barely needs it.
- **Connection sizing:** keep Prisma's pool (`connection_limit` in the URL) below the server's `max_connections` (default 100), leaving headroom for migrations and admin sessions.
- **No scale-to-zero to manage** — but you now own uptime, disk, and backups: monitor free space on the data volume, keep it on encrypted storage (`SECURITY.md` §4.3), and treat the nightly dump (§10) as the durable record.

### 8.2 Upstash Redis + BullMQ
- Upstash bills **per command**. BullMQ workers poll and renew locks — a naive setup with many queues/workers can burn hundreds of thousands of commands/day at zero traffic. Mitigations: one shared Redis connection per process; only instantiate `QueueEvents` once (in the API); modest worker concurrency; no repeatable jobs with sub-minute intervals; monitor the Upstash dashboard command count weekly.
- The **Python worker uses the official `bullmq` Python package** (it exists and is maintained, but trails the Node version). Pin its version; smoke-test stalled-job recovery + progress events in CI against a real Redis before each upgrade. If it ever becomes the bottleneck, fallback plan: a thin Node consumer on Droplet B that shells the Python pipeline — documented so nobody "solves" this by merging repos.
- **Escape hatch:** both droplets can share a **DigitalOcean VPC** (same region). If Upstash command costs outgrow ~$30/mo, self-host Valkey on Droplet B reachable only over the VPC (never the public internet). The "queue must be external" rationale in `SYSTEM_ARCHITECTURE.md` §5 assumes no private network; a VPC removes that assumption.

### 8.3 Cloudflare R2
- Configure **lifecycle rules at bucket setup** (they are part of infra, `infra/`): `tmp/body-photos/*` → delete after 1 day; `tmp/jobs/*`, `tmp/exports/*` → 7 days. These rules are a privacy control (SRS FR-09), not housekeeping — treat changes as security-reviewed.
- Enable object versioning on `users/*` (accidental-overwrite recovery) but **not** on `tmp/*` (versioning would resurrect "deleted" body photos).

### 8.4 Socket.io
- Single API instance (MVP): default in-memory adapter is fine. The moment a second instance appears behind the load balancer, add `@socket.io/redis-adapter` on Upstash — put it in the Stage-2 scaling checklist so horizontal scaling isn't silently broken for WS.

---

## 9. Capacity Reality Check (reconciling SRS NFR-04)

The SRS targets "10,000 concurrent consumers" — that is **not** an MVP-droplet target. Phase it honestly:

| Phase | Infra (TECH_STACK §7) | Realistic capacity |
|---|---|---|
| MVP | 2×$24 droplets | ~100–300 concurrent API users; ~200–500 AI jobs/day |
| Early prod | GP + CPU-optimized droplets | ~1–2 k concurrent; ~5 k jobs/day |
| Stage 2 | + LB, horizontal API, burst GPU, read replicas | 10 k concurrent (the NFR-04 figure lives here) |

Scale triggers (measure, don't guess): API CPU > 70% sustained → bigger/more Droplet A; queue wait p95 > 5 min → scale Droplet B; then per `SYSTEM_ARCHITECTURE.md` §7.

---

## 10. Backup, Recovery & Deploy Safety

| Asset | Mechanism | RPO / RTO |
|---|---|---|
| Postgres (all domain data) | **Built:** nightly `pg_dump` → R2, AES-256 encrypted, sha256 sidecar, 30-day retention (`scripts/backup/`, the `backup` compose service, 04:30 UTC). **Future:** WAL archiving to R2 for PITR when RPO matters | RPO ≤ 24 h (nightly), → ≈ 0 with WAL archiving (not built); RTO < 1 h — restore the dump into a fresh Postgres, repoint `DATABASE_URL`. The drill (`pg-restore-drill.sh`) times download, decrypt and `pg_restore`; **record the measured seconds in `PROGRESS.md` after each quarterly drill** (none run against a real database yet). Server provisioning and DNS/env changes are on top of the measured time |
| R2 user assets | Versioning on `users/*` + monthly `rclone` sync to a second bucket/account | RPO 1 mo (assets are re-derivable from originals; originals are what matters) |
| Redis | **None — by design.** Queues/caches are rebuildable; `processing_jobs` is the durable record. Losing Redis loses in-flight jobs → the stuck-job sweeper (§4.1) fails + notifies them. Never put data you can't lose in Redis. |
| Config/secrets | GitHub Environments + Doppler; rotation runbook in `infra/` | — |

- **Before restoring Postgres from a backup, set `ORPHAN_SWEEP_MODE=off`** and keep it off until the restore is verified. Rows created after the backup are gone while their R2 files are not; the nightly R2 orphan sweep (`DATA_LIFECYCLE.md` §5) would take those files for orphans and delete them once they are a day old. The mode is `dry-run` unless the env var is exactly `delete`; switch it to `delete` only after reading the dry-run counts in the logs ("judged N, would delete M") for a few nights.
- **Quarterly DR drill** (`REPOSITORY_MANAGEMENT.md` §13): restore the latest `pg_dump` (or PITR) into a fresh staging Postgres + point staging at it + spot-check signed URLs against the backup bucket. A backup that's never been restored is a hope, not a backup.
  **As built:** `docker compose run --rm backup pg-restore-drill.sh` fetches the newest backup, verifies its checksum, decrypts, restores into a throwaway `restore_drill_*` database (it refuses any other name), checks `_prisma_migrations` against the checkout and prints row counts only, then drops the database. Steps and commands: `docs/DEPLOYMENT.md` "Backups". `backup` turns unhealthy when the last successful run is older than 26 h; wiring that to an alert is part of the monitoring work (§1).
- **Migration safety:** `prisma migrate deploy` runs as a gated deploy step, always exercised against a throwaway Postgres (a CI `services: postgres` container, or staging) first. Destructive migrations (drop/rename) ship in two releases: additive + backfill first, removal after.
- **Rollback:** immutable images tagged by SHA — rollback is redeploying the previous tag. A migration-dependent rollback needs the two-release pattern above; never `migrate down` in production against live data.
