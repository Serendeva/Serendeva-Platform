# Deploying Séréndeva (Droplet A)

One droplet runs nginx (TLS), the API (+ the `platform` queue worker), the web portal and Postgres, all from
`docker-compose.prod.yml`. Redis is Upstash and files are Cloudflare R2 (both external). The AI worker runs on
another host (`serendeva-ai`) and talks to the API only through Redis, R2 and the signed
`/internal/jobs/:id/callback`.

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
deploy and an easy rollback (set the previous tag, `up -d`). Never run `prisma migrate` down against live data;
destructive migrations ship in two releases (`AGENTS/OPERATIONS_AND_RELIABILITY.md` §10).

## Operating notes
- Logs: `$C logs -f api` (JSON). The final failure of a platform job logs a line ending `-- giving up`; that
  line is not sent to Sentry (only HTTP-request failures are), so alert on it in the logs.
- Error tracking is optional. In `.env.prod` set `SENTRY_DSN` (empty = off), and optionally
  `SENTRY_ENVIRONMENT` (default `production`), `SENTRY_RELEASE` (the git SHA you pinned the images to, so
  events group by release) and `SENTRY_TRACES_SAMPLE_RATE` (0..1, default 0). Then `up -d` to recreate the API.
  Only unexpected 5xx failures are sent, with bodies, headers, cookies, tokens, emails and measurements removed
  (`AGENTS/OPERATIONS_AND_RELIABILITY.md` 3.3.1). The API container needs outbound HTTPS to `*.ingest.sentry.io`.
  In the Sentry project, also switch on "Prevent Storing of IP Addresses".
- Nightly R2 orphan sweep starts in `dry-run`; read its counts in the logs ("judged N, would delete M") for a few
  nights, then set `ORPHAN_SWEEP_MODE=delete`. Set it to `off` before restoring a database backup.
- Only the exact word `delete` deletes files; anything else is a dry run.
