# Deploying Séréndeva (Droplet A)

One droplet runs nginx (TLS), the API (+ the `platform` queue worker), the web portal and Postgres, all from
`docker-compose.prod.yml`. Redis is Upstash and files are Cloudflare R2 (both external). The AI worker runs on
another host (`serendeva-ai`) and talks to the API only through Redis, R2 and the signed
`/internal/jobs/:id/callback`.

Landing on a new server for the first time? Follow the ordered checklist in `docs/SERVER_LANDING.md`; this file holds
the detail of each step.

## What the stack guarantees
- Compose refuses to start when a required variable is empty (`${NAME:?}`); the API itself refuses to start in
  production with weak, missing, shared or default JWT secrets, and the purge job refuses to run without a
  `TOMBSTONE_HMAC_SECRET` of at least 32 characters.
- Order: Postgres healthy -> `migrate` (one-shot `prisma migrate deploy`) succeeded -> API healthy -> nginx.
  A failed migration leaves the previous API running.
- Containers drop all capabilities, cannot gain privileges, run as a non-root user (nginx and Postgres start as
  root only to bind the port / fix volume ownership), and the API and web filesystems are read-only.
- nginx terminates TLS, redirects HTTP, forwards WebSockets (`/socket.io/`), applies coarse per-IP limits
  (tighter on `/api/v1/auth/`), sets `X-Forwarded-For` to the connecting address (the API trusts exactly one
  hop), hides `/docs` and `/health/ready`, and exposes `/internal/jobs/` for the worker's callbacks.
- The `backup` container (below) dumps the database nightly; it runs non-root with a read-only filesystem.

## One-time server setup
1. Docker + the compose plugin on the droplet; point `DOMAIN` at it (DNS A/AAAA record).
2. Copy the repo's `docker-compose.prod.yml` and `docker/nginx/templates/` to the server (or check the repo out).
3. `cp .env.prod.example /opt/serendeva/.env.prod`, `chmod 600`, fill in every value
   (`openssl rand -hex 32` for each secret). Keep it outside the checkout; never commit it.
4. Log in to the registry the images are pushed to (GHCR) if they are private.

## First TLS certificate (not exercised yet: needs a real domain)
nginx will not start without a certificate, so create a throwaway one, start nginx, then swap in the real one:
```sh
export DOMAIN=...; C="docker compose --env-file /opt/serendeva/.env.prod -f docker-compose.prod.yml"
docker run --rm -v serendeva_letsencrypt:/etc/letsencrypt --entrypoint sh alpine/openssl -c \
  "mkdir -p /etc/letsencrypt/live/$DOMAIN && openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
   -subj /CN=$DOMAIN -keyout /etc/letsencrypt/live/$DOMAIN/privkey.pem -out /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
$C up -d
# replace the throwaway certificate with a real one (HTTP-01 through nginx's /.well-known/ location)
$C run --rm certbot sh -c "rm -rf /etc/letsencrypt/live/$DOMAIN && certbot certonly --webroot -w /var/www/certbot \
   -d $DOMAIN --email YOU@EXAMPLE --agree-tos --no-eff-email"
$C exec nginx nginx -s reload
```
Renewal: `$C run --rm certbot certbot renew --webroot -w /var/www/certbot` from a weekly cron on the host (the
nginx container reloads itself every 6 hours and picks the new certificate up).

## Deploying
```sh
C="docker compose --env-file /opt/serendeva/.env.prod -f docker-compose.prod.yml"
$C pull && $C up -d          # migrate runs first; a failing migration stops here
$C ps                         # api and web should be "healthy"
curl -fsS https://$DOMAIN/health
```
Pin `API_IMAGE`, `WEB_IMAGE` and `MIGRATE_IMAGE` in `.env.prod` to an exact tag (the git SHA) for a repeatable
deploy and an easy rollback (set the previous tag, `up -d`). The deploy workflows push only the SHA and the tag name,
never `:latest`, which is what the compose file falls back to when a variable is empty: the first manual `up -d`
therefore fails to pull until the three variables name a tag that exists. Never run `prisma migrate` down against live data;
destructive migrations ship in two releases (`AGENTS/OPERATIONS_AND_RELIABILITY.md` §10).

### Automated deploy (GitHub Actions) — written, not yet run
`deploy-api.yml` and `deploy-web.yml` run when a `v*` tag is pushed (or by hand from the Actions tab). Both refuse
any commit that is not on `main` (`.github/scripts/assert-on-main.sh`), so tag a commit only after the
`develop` -> `main` promotion. Each one builds its image(s), pushes `ghcr.io/serendeva/serendeva-{api,migrate,web}`
tagged with the git SHA (and the tag name), then `.github/scripts/deploy-to-droplet.sh` copies this revision's
`docker-compose.prod.yml` and nginx templates to the server, pulls the images, runs `up -d --no-build --wait` for its
own services only (`migrate` then `api`, or `web`) and reloads nginx. The images are pinned through the environment
of the remote `docker compose` call, so `.env.prod` is not edited. Only one deploy runs at a time (`deploy-production`
concurrency group). The API workflow also applies the migrations to a throwaway Postgres before it pushes anything.

**Switched off until the server exists.** The build, the migration check and the image push run on every tag, but the
server steps run only when the repository variable `DEPLOY_ENABLED` is `true`. Set it after the one-time setup above.

In the repository's `production` environment (Settings -> Environments; it does not exist until a workflow first references it), set:

| Kind | Name | Meaning |
|---|---|---|
| Variable | `DEPLOY_ENABLED` | `true` to let the workflows touch the server |
| Variable | `DEPLOY_DOMAIN` | public host name, used for the health check after the swap |
| Variable | `DEPLOY_PATH` | optional; directory with `.env.prod` and the compose file (default `/opt/serendeva`) |
| Secret | `DEPLOY_HOST`, `DEPLOY_USER` | where the runner connects over SSH |
| Secret | `DEPLOY_SSH_KEY` | private key of a deploy-only user that may run `docker compose` |
| Secret | `DEPLOY_KNOWN_HOSTS` | the server's host key line (`ssh-keyscan -t ed25519 HOST`, checked by hand); the connection fails if it differs |

First run: the first push creates the GHCR packages. The images carry an `org.opencontainers.image.source` label, which
links the packages to this repository so the job's token can pull them on the server; confirm each package shows the
repository under Package settings. The token is used for the length of the deploy and the server logs out afterwards.
Also add a required reviewer to the `production` environment if deploys should wait for a person.

**What actually protects production (read before setting `DEPLOY_ENABLED=true`).** The "commit must be on `main`" check
(`assert-on-main.sh`) and the job `if` live in the workflow file, so they only guard against a mistake: anyone who can
push a branch or a tag can change the file that is checked. The real gate is GitHub's own settings. On 2026-11-14 they
were **not available** to this repository (the organisation is on the free plan and the repository was private), so branch
protection, tag rulesets and environment protection rules (required reviewers, "Deployment branches and tags") all
returned "Upgrade to GitHub Pro". The repository became public on 2026-12-09, which lifts that limit, but nothing is
enabled yet. The only environment that exists is `serendev`; there is no `production` one, and the
workflows create it with no rules on their first run. Until the settings are enabled, treat every member with write access as
able to deploy and to read the `production` secrets, and keep that list short. Then, in order of value:

1. After upgrading (or making the repository public): restrict the `production` environment to `main` and to `v*` tags,
   add a ruleset so only maintainers can create `v*` tags, and require a reviewer. Then the checks above are an
   extra layer, not the only one.
2. Put the deploy secrets in the `production` environment, not at repository level, so a workflow that does not name
   that environment cannot read them.
3. Limit what the SSH key can do on the server: a dedicated deploy user in the `docker` group is root-equivalent, so
   prefer an `authorized_keys` entry with `command="/opt/serendeva/deploy-entry.sh"`, `restrict`, which runs only the
   pull / up / reload steps. (Not built.)

**Rollback:** run the workflow again (Actions -> Deploy API / Deploy Web -> Run workflow) with the previous tag
selected; its images are still in GHCR. A migration is not rolled back, so a release that dropped or renamed a column
needs the two-release pattern first.

## Local rig (no server needed)
No server exists yet, so acceptance that said "on staging" runs on one machine instead
(`docs/decisions/no-server-local-rig-fallback.md`). One command starts the API, Postgres, Redis, a local S3 server
(RustFS, standing in for Cloudflare R2) and the AI worker. No Cloudflare account or token is needed: the S3 server
holds two buckets, `serendeva-assets` and `serendeva-worker`, and three users whose policies match the production
split (`docs/decisions/worker-bucket.md`). It is not production: `NODE_ENV=staging`, no nginx, no TLS, the API
listens on `127.0.0.1:3001` only (the S3 server on `127.0.0.1:9000`), and everything lives in named volumes.

**Needs:** Docker with the compose plugin, Node 22.2 or later, `openssl`, and the AI repository checked out **next to this
one** (`../Serendeva-AI`; the worker image is built from it).

```sh
pnpm rig:up       # generates docker/rig/rig.env, starts the S3 server and provisions it, builds the images,
                  # runs the migrations, starts everything and waits until it is healthy
pnpm rig:smoke    # checks the stack end to end (below)
pnpm rig:test-storage  # proves the bucket policies and the ownership check against the S3 server (below)
pnpm rig:logs     # the last 100 lines of every service
pnpm rig:down     # stop it; add -v to wipe the database volume
```

**Files in `docker/rig/` (the `*.env` files are git-ignored):**

| File | Holds |
|---|---|
| `docker-compose.rig.yml` | the stack; the signing secret is interpolated into both the API and the worker |
| `rig.env` | generated by `rig:up`: database password, JWT secrets, `INTERNAL_SERVICE_SECRET`, and the S3 server's admin login, bucket names and one access key pair per role. Only ever added to, never overwritten |

`rig:up` creates the buckets, users and policies itself (`scripts/rig/provision-s3.mjs`, safe to run again). The users:

| User | Can do |
|---|---|
| API | read and write both buckets |
| worker, write | read, write and delete in `serendeva-worker` only |
| worker, read-only | read `serendeva-assets` only |

Nothing is printed but names. The old `api-r2.env` and `worker-r2.env` files are no longer used and can be deleted.

**What `pnpm rig:smoke` proves:** the API is ready; a new account can upload two garment photos (each answered
`202`, the original written to the assets bucket before the job exists) and each leaves a `garment:process` job;
the **real AI worker** processes both (cut-out with U2-Netp, category with FashionCLIP, thumbnail and colours with
Pillow): each job ends `COMPLETED`, the garment is `READY` with a thumbnail, the cut-out and thumbnail were
copied from the worker bucket into the assets bucket and the staged copies released; a real `outfit:recommend`
round trip completes (API -> Redis -> worker -> result -> API) and returns at least one outfit; and a real
`avatar:generate` round trip from saved measurements ends `READY` with a real `.glb` and `.webp`, both copied into the
assets bucket, and no body photo left in the worker bucket. With `RIG_BODY_PHOTO=/path/to/photo.jpg` (a whole-body
photo of one standing person, feet included; never commit one) the body-photo flow runs too. It then deletes the
garments it created. The pictures are small synthetic shirts on a plain floor (a flat colour has no subject, so
the cut-out would rightly fail), not photos. Output never contains a secret or a signed URL. Failures say which
step failed.

**What `pnpm rig:drills` proves** (BL-122; needs `rig:up` first, takes about 30 seconds): the safety nets work against the
real Redis, worker and API. (1) A job with a contract version the worker does not speak is answered at once with a coded
`CONTRACT_VERSION_MISMATCH` failure, not retried. (2) A callback signed with the wrong key, or correctly signed but an hour
old, is refused by the API (HTTP 403), while a correctly signed one gets past the guard; an unknown job id is acknowledged
with 200, so a late result for a deleted job does not make the worker retry. (3) A job that fails on every attempt (the S3
server is stopped for the drill and started again, also on failure) ends in BullMQ's `failed` state after exactly three
attempts, with a reason that names the job type and no key. The jobs are raw BullMQ jobs with no database row, so the
API ignores them; the drills do not show the API marking a real job FAILED (that is covered by its own tests).

**What `pnpm rig:restore-drill` proves** (BL-068; needs the rig's `postgres` and `s3` up and its database migrated, about
20 seconds): a real backup of the rig database is made with the production image and script (`pg-backup.sh`: dump, AES-256
encryption, upload with a checksum), a brand-new empty Postgres is started in place of the lost one, and the newest backup
is restored into it with the production drill (`pg-restore-drill.sh`) and the row counts compared. It prints the data
size, the backup size and time, and the restore time. `DRILL_SEED_USERS=2000 DRILL_SEED_GARMENTS=50 pnpm rig:restore-drill`
adds that many synthetic rows first (removed again afterwards) to measure at a larger size. The rig's S3 server stands in
for R2 and everything runs on one machine, so the times are "seconds on one machine", not production figures. The results
are recorded in `docs/GO_NO_GO_2027-01.md`.

**The AI models.** The worker needs its local models, so the first `pnpm rig:up` also runs a one-shot `weights`
service that downloads them into a named volume (FashionCLIP, 606 MB, the MediaPipe pose model, 5.8 MB, and U2-Netp,
4.6 MB: SHA-256 checked, resumable)
before the worker starts. A later `rig:up` only re-checks them. `pnpm rig:down -v` wipes the volume, so the next
start downloads again. It needs internet. Without the files the worker would stop at start-up with an error that
names the model.

**What `pnpm rig:test-storage` proves** (needs `rig:up` first): against the real S3 server, the worker's write
user cannot write the assets bucket, its read-only user cannot write or delete there or touch the worker bucket, a
result's files are copied across and the staged copies released, a stranger's key is refused and writes nothing,
and a file the worker never staged fails the result. Real Cloudflare R2 is not covered: cross-bucket copy and
token scoping there are still unverified.

**What it does not prove:**
- **Garment quality.** The smoke proves the round trip with synthetic pictures. How well the cut-out and the
  category come out on real photos of clothes is not measured by it (BL-099 and BL-100 each still owe that check).
- **A result that names another user's key.** The smoke used to post such a result itself; with a live worker
  consuming the jobs it would race it, so it no longer does. It is covered by the API's e2e test
  (`wardrobe.e2e-spec.ts`) and, against this S3 server, by `pnpm rig:test-storage`.
- Anything about TLS, nginx, a domain, or the production compose file.
- The account it registers stays in the rig database (account deletion has a 30-day grace period); `rig:down -v`
  clears it.

The S3 server's data is the rig's own, so the API's orphan sweep is still set to `off` there: it is not what the rig
is for, and `rig:down -v` wipes the buckets anyway.

## Operating notes
- Suspend an account, and act for someone who cannot sign in (#310, #315, `SECURITY.md` §2.5):
  `$C exec api node dist/cli/account.js suspend someone@example.com --reason "Spam in garment names" --by dimath`
  `lift` undoes a suspension; `erase` requests deletion for someone who asked through the privacy contact (erased 30
  days later, as with their own request); `export` writes their data export to standard output, nothing else
  (`$C exec -T api node dist/cli/account.js export someone@example.com --reason "Access request" --by dimath > export.json`,
  then send the file to them securely and delete your copy). All four take both flags, once each, and record them.
  **Every reason is shown to the owner** (a suspension's in its email, all of them in their data export), so keep
  it factual; `--by` never is. A suspension ends every session at once and refuses sign-in, and the owner is emailed
  the reason and the date the account would be erased (12 months after the first suspension); no HTTP route can do
  this. Exit 1 means no account has that address, exit 2 wrong arguments, exit 3 the command failed and nothing
  changed (also: the purge is already erasing the account), exit 4 the change was made but the email was not sent:
  after a `suspend`, run it again to retry the email (it records again); after a `lift`, a second lift sends nothing,
  so tell the owner another way. Open realtime connections receive nothing and close when their access token expires
  (15 minutes by default); `lift` also switches back on an account that was switched off by hand.
- Logs: `$C logs -f api` (JSON). The final failure of a platform job logs a line ending `-- giving up`; that
  line is not sent to Sentry (only HTTP-request failures are), so alert on it in the logs.
- Email: `PRIVACY_CONTACT_EMAIL` (optional, #315) is the privacy contact named in the account-suspended email; set it, and put the same address in the privacy notice's "Changes and contact" (`apps/web/src/content/legal.ts`), before public release. `RESEND_API_KEY` and `EMAIL_FROM` are required in `.env.prod` (compose and the API both refuse to start without
  them). Verify the sending domain in Resend first (add its DNS records and wait for "Verified"); until then Resend only
  delivers to the account owner's address. Put them in `.env.prod` **before** deploying a build that contains the Resend
  adapter. After the first deploy, register a throwaway account and check the verification mail really arrives
  (inbox and spam), and that `docker compose logs api` shows `Emails are sent through Resend`. Mail failures log
  `Could not send the ... email to user <id>` (no address or link).
- Error tracking is optional. In `.env.prod` set `SENTRY_DSN` (empty = off), and optionally
  `SENTRY_ENVIRONMENT` (default `production`), `SENTRY_RELEASE` (the git SHA you pinned the images to, so
  events group by release) and `SENTRY_TRACES_SAMPLE_RATE` (0..1, default 0). Then `up -d` to recreate the API.
  Only unexpected 5xx failures are sent, with bodies, headers, cookies, tokens, emails and measurements removed
  (`AGENTS/OPERATIONS_AND_RELIABILITY.md` 3.3.1). The API container needs outbound HTTPS to `*.ingest.sentry.io`.
  In the Sentry project, also switch on "Prevent Storing of IP Addresses".
- Nightly R2 orphan sweep starts in `dry-run`; read its counts in the logs ("judged N, would delete M") for a few
  nights, then set `ORPHAN_SWEEP_MODE=delete`. Set it to `off` before restoring a database backup.
- Only the exact word `delete` deletes files; anything else is a dry run.

## Backups
The `backup` service dumps the database once a day at `BACKUP_AT_UTC` (default 04:30 UTC, after the API's 02:30
sweep, 03:00 prune and 03:30 account purge), encrypts the dump while it streams (AES-256-CBC, PBKDF2) and uploads
it to R2 as `pg/serendeva-YYYYMMDDTHHMMSSZ.dump.enc` plus `...dump.enc.sha256` (checksum of the encrypted file,
uploaded last: an object without its sidecar is not a complete backup). A dump under 10 KiB, a failed `pg_dump`
or a failed upload exits non-zero and uploads nothing. The container logs one line per run and is `unhealthy`
when the last success is over 26 h old (`$C ps`).

| Variable (`.env.prod`) | Meaning |
|---|---|
| `BACKUP_DEST` (required) | `s3://BUCKET/PREFIX`. Use a bucket of its own, not `R2_BUCKET_NAME` |
| `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` (required) | R2 API token limited to the backup bucket; `R2_ENDPOINT` is shared |
| `BACKUP_PASSPHRASE` (required) | Encrypts every dump. Keep a copy offline; lose it and every backup is unreadable |
| `BACKUP_AT_UTC`, `BACKUP_RETENTION_DAYS` | `HH:MM` (default `04:30`) and days to keep (default `30`) |

**Retention.** After each upload, backups older than `BACKUP_RETENTION_DAYS` are deleted, but never while fewer than
three newer ones exist and never the one just made. A backup can therefore outlive an erased account by up to
that many days: see `AGENTS/DATA_LIFECYCLE.md` "Backups and erasure". Also set an R2 lifecycle rule on the bucket
(expire after 35 days) in case the job stops. Changing the passphrase does not re-encrypt old backups; keep the old
one until they have expired.

First run and checks:
```sh
C="docker compose --env-file /opt/serendeva/.env.prod -f docker-compose.prod.yml"
$C build backup && $C up -d backup
$C run --rm backup pg-backup.sh          # one backup now: prints "backup ok name=... bytes=..."
$C ps backup                              # healthy
```
The image has no registry copy yet, so `$C pull` fails for it; use `$C pull --ignore-buildable`.

### Restore drill (quarterly, and after any change to backups)
A backup nobody restored is a hope. The drill restores the newest backup into a throwaway database and drops it.
Run it against a scratch Postgres, not production (a restore loads CPU and disk):
```sh
docker run -d --name drill-pg --network serendeva_default -e POSTGRES_PASSWORD=drill postgres:17-alpine
$C run --rm -v "$PWD/packages/database/prisma/migrations:/migrations:ro" \
  -e PGHOST=drill-pg -e PGUSER=postgres -e PGPASSWORD=drill -e PGDATABASE=postgres \
  backup pg-restore-drill.sh --migrations-dir /migrations      # add --backup NAME for an older one
docker rm -f drill-pg
```
It verifies the checksum, decrypts, restores into `restore_drill_*` (any other database name is refused), checks the
newest migration against the checkout, prints `users` / `garments` counts (numbers only, never rows) and timings, and
always drops the database. A passing run ends with `drill ok`. Checklist: (1) run it, (2) compare the counts with
the live ones, (3) note the `total` seconds (RTO target: under 3600 s; it excludes provisioning the server),
(4) check the newest backup is under 26 h old, (5) confirm the passphrase held offline still decrypts (the drill
uses the one in `.env.prod`; once per drill add `-v /path/to/offline-copy:/key:ro -e BACKUP_PASSPHRASE_FILE=/key`), (6) record the
date and timings in `PROGRESS.md`. Not covered: the R2 asset bucket and signed URLs.

### Restoring for real
1. Set `ORPHAN_SWEEP_MODE=off` in `.env.prod` and `$C up -d api` (rows created after the backup are gone while their
   files are not; the sweep would delete those files). Keep it off until the restore is verified.
2. Stop the API: `$C stop api web`. Provision a fresh Postgres (or empty the broken one).
3. Decrypt and restore by hand, newest backup first: fetch both objects, check `sha256sum` against the sidecar, then
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:PASSFILE -in X.dump.enc -out X.dump` and
   `pg_restore --no-owner --no-acl --dbname=NEW_DB X.dump`. (`pg-restore-drill.sh` shows each step.)
4. Point `DATABASE_URL` and the `POSTGRES_*` values at it, `$C up -d` (the `migrate` step brings an older backup up
   to the current schema), and check `curl -fsS https://$DOMAIN/health`.
5. Re-apply account deletions requested after the backup (they are not in it, see `DATA_LIFECYCLE.md`); deletions
   requested before it are erased again by the nightly purge on its own.
6. After reading a few nights of `dry-run` counts, set `ORPHAN_SWEEP_MODE` back to `dry-run`, then `delete`.

Not built: WAL archiving (point-in-time recovery); until then the RPO is the 24 h between dumps.
