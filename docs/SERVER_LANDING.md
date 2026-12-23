# Server landing runbook and readiness checklist (BL-135)

One ordered list for the day a server and a domain exist, so that BL-063 (staging or first deploy), BL-062 (first run of
the deploy workflows) and BL-120 (the AI worker on Droplet B) take one day, not a week of rediscovery.

**Status: written on paper, never run.** No server, domain or budget exists (`docs/decisions/no-server-local-rig-fallback.md`).
Every step below comes from files in the two repositories; nothing was executed on a real host. Treat the first landing
as the test of this document and correct it in the same PR that records the result.

The detail of each step lives in `docs/DEPLOYMENT.md`; this file gives the order, the gates between steps, and the
checks that tell you a step worked. `[owner]` marks a step only the account owner can do (a purchase, a dashboard, a
secret that must not pass through chat). On Droplet A, `$C` is the compose shorthand from `docs/DEPLOYMENT.md`:
`C="docker compose --env-file /opt/serendeva/.env.prod -f docker-compose.prod.yml"`.

## 0. Decide before touching anything
Do not start provisioning until every row has an answer written in an issue or a decision note.

| Decision | Why it blocks | Answer |
|---|---|---|
| Provider, size and monthly budget for Droplet A and Droplet B | nothing can be created without it | |
| Domain name and who controls its DNS | the TLS certificate, CORS origins and the mobile API URL all use it | |
| Billing owner | someone has to receive the invoice and the abuse notices | |
| GitHub plan | environment protection, tag rulesets and branch protection need a paid plan (`docs/DEPLOYMENT.md`, "What actually protects production") | |
| Resend sending domain | until it shows "Verified", mail reaches only the account owner and the API refuses to start without the key | |
| Production R2 buckets | see step 3; one for assets, one for backups, one for the worker once BL-140 is done | |
| Production Upstash Redis database | the API and the worker must use the same one | |

## 1. Provision the hosts `[owner]`
1. Create Droplet A (API, web, Postgres, nginx) and Droplet B (AI worker). The worker is CPU only and has no inbound
   traffic.
2. On each: update the OS, enable automatic security updates, install Docker with the compose plugin, create a
   non-root deploy user, disable password login for SSH.
3. Firewall: Droplet A allows 22, 80 and 443 only. Droplet B allows 22 only (the worker publishes no port; it reaches
   Upstash, R2 and Droplet A's public URL outward). Restrict 22 to known addresses if the provider allows it.
4. `mkdir -p /opt/serendeva` on Droplet A, owned by the deploy user, mode 750.

Check: `docker compose version` works for the deploy user on both hosts; `ssh` as that user succeeds with the key you
will give GitHub (step 5), and only with that key.

## 2. DNS `[owner]`
1. A (and AAAA if the host has IPv6) record for `DOMAIN` pointing at Droplet A.
2. The DNS records Resend lists for the sending domain (SPF, DKIM, and the return path). Wait for "Verified".

Check: `dig +short DOMAIN` returns Droplet A's address from outside the network. Certbot's HTTP-01 challenge in step 6
fails until this is true.

## 3. Cloud accounts `[owner]`
R2 tokens scope per bucket, not per prefix, so the number of buckets is the number of boundaries.

| Bucket | Used by | Token | Notes |
|---|---|---|---|
| assets (`R2_BUCKET_NAME`) | API | API token, Object Read and Write on this bucket only | the files users upload |
| backups (`BACKUP_DEST`) | `backup` container | its own token, this bucket only | never the assets bucket; add a lifecycle rule that expires objects after 35 days |
| worker (`R2_WORKER_BUCKET_NAME`, e.g. `serendeva-worker`) | AI worker (write), API (read, write, delete) | worker-write token: Object Read and Write on this bucket only | where the worker leaves results and where body photos are staged; add a lifecycle rule that expires objects after 1 day. The API copies a result to the assets bucket after checking it belongs to the job (`docs/decisions/worker-bucket.md`) |
| assets, read by the worker | AI worker | worker-read token: Object Read on the assets bucket only | the worker never writes the assets bucket. It can still read all of it |

Three tokens in all: API (Object Read and Write on assets and worker), worker-write, worker-read. Until the worker bucket is
set up, leave `R2_WORKER_BUCKET_NAME` unset on the API: it then uses the assets bucket for both, as before, and the
worker keeps its old token. Switch the API and the worker **together**, with no job queued or running (they must agree on
where results and body photos live; see Rollout in `docs/decisions/worker-bucket.md`). The two old single-bucket tokens
are revoked afterwards (#227).

Give every production token a TTL and put the expiry date in the team calendar. Create the tokens with the Cloudflare
dashboard and type them straight into the env files; do not paste them into a chat, an issue or a commit.

Also: the Upstash Redis TLS URL (`rediss://...`), the Resend API key, a Sentry DSN if error tracking is wanted, and the privacy contact address (`PRIVACY_CONTACT_EMAIL`, #315; the same address goes into the privacy notice's "Changes and contact" before public release).

## 4. Secrets on Droplet A `[owner]`
1. `cp .env.prod.example /opt/serendeva/.env.prod && chmod 600 /opt/serendeva/.env.prod`. Keep it outside any checkout.
2. Fill every value. `openssl rand -hex 32` for each of `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
   `TOMBSTONE_HMAC_SECRET`, `INTERNAL_SERVICE_SECRET` and `POSTGRES_PASSWORD`; the two JWT secrets must differ.
   `DATABASE_URL` must use the same user, password and database as the `POSTGRES_*` values and host `postgres`.
3. `BACKUP_PASSPHRASE`: `openssl rand -base64 32`. **Store a copy offline now**, away from the server and from the
   backups. Without it no backup can be read, and changing it does not re-encrypt old ones.
4. `WEB_ORIGIN` and `MOBILE_ORIGIN` are the real origins. `ORPHAN_SWEEP_MODE` stays `dry-run`.
5. **Pin the images.** The deploy workflows push `ghcr.io/serendeva/serendeva-{api,migrate,web}` tagged with the git SHA
   and the tag name, and never `:latest`, but the compose file falls back to `:latest` when `API_IMAGE`, `WEB_IMAGE` or
   `MIGRATE_IMAGE` is empty. For the manual first start in step 7, set the three variables to the first pushed tag.
   (Later deploys pin through the environment of the remote call and do not edit this file.)

Check: `docker compose --env-file /opt/serendeva/.env.prod -f docker-compose.prod.yml config -q` on the server prints
nothing. Compose refuses empty required values, so this fails loudly if one was missed.

## 5. GitHub `[owner]`
1. Settings, Environments: create `production` (the first workflow run also creates it, with no rules).
2. Secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (a key used for nothing else), `DEPLOY_KNOWN_HOSTS` (the line
   from `ssh-keyscan -t ed25519 HOST`, compared by hand with the host's own key).
3. Variables: `DEPLOY_DOMAIN`, optionally `DEPLOY_PATH` (default `/opt/serendeva`). **Leave `DEPLOY_ENABLED` unset.**
   It is switched on in step 8, after the first manual start.
4. If the plan allows it: restrict the environment to `main` and `v*` tags, add a tag ruleset, require a reviewer.
   If it does not, say so in the PR that records the landing and keep the list of people with write access short.
5. Promote `develop` to `main` first (BL-126). The deploy workflows refuse a commit that is not on `main`.

Check: a `v*` tag pushed on `main` builds and pushes both images and ends with the notice "DEPLOY_ENABLED is not 'true'".
That run is the first proof that the build, the migration check and the GHCR push work, and it costs no server time.
After it, open each GHCR package's settings and confirm the repository is linked, so the job token can pull it.

## 6. First TLS certificate and bring-up on Droplet A
Follow `docs/DEPLOYMENT.md` "First TLS certificate" exactly: throwaway certificate, `up -d`, swap in the real one with
certbot, reload nginx. Add the weekly renewal cron on the host.

Check, in this order:
1. `$C ps`: `postgres`, `api` and `web` are `healthy`; `migrate` exited with code 0.
2. `curl -fsS https://DOMAIN/health` answers; `https://DOMAIN/docs` and `/health/ready` are hidden.
3. The browser shows a valid certificate; `curl -I http://DOMAIN` redirects to HTTPS.
4. `$C logs api | head` shows `Emails are sent through Resend` and no warning about a weak or shared secret.

## 7. Backups before any real data
1. `$C build backup && $C up -d backup`, then `$C run --rm backup pg-backup.sh` and read `backup ok name=... bytes=...`.
2. `$C ps backup` is `healthy`.
3. Run the restore drill once (`docs/DEPLOYMENT.md`, "Restore drill") and write the date and the `total` seconds in
   `PROGRESS.md`. That is also the evidence BL-068 needs.
4. Confirm the offline passphrase copy decrypts one backup (the drill's `BACKUP_PASSPHRASE_FILE` option).
5. Confirm the R2 lifecycle rule on the backup bucket exists.

## 8. Switch the workflows on
1. Set `DEPLOY_ENABLED` to `true`.
2. Run Deploy API, then Deploy Web, from the Actions tab on the same tag. The API goes first because its `migrate`
   step gates it.
3. Check `$C ps` and the public `/health` again, and read the run's last step, "The public health check answers".
4. Practise the rollback once: rerun the workflow on the previous tag and confirm the stack comes back healthy.

## 9. The AI worker on Droplet B (BL-120)
The AI repository has no CI and no deploy workflow; the worker is deployed by hand
(`Serendeva-AI/AGENTS/OPERATIONS_AND_RELIABILITY.md` section 8).
1. Copy `docker-compose.prod.yml` from `serendeva-ai` and build or pull the worker image.
2. Env file (kept in the team's secret store, never in git): the same `REDIS_URL` as the API;
   `QUEUE_PREFIX` empty, because the production compose file does not pass a prefix to the API;
   `PLATFORM_API_URL=https://DOMAIN`; `INTERNAL_SERVICE_SECRET` equal to the API's; the worker's R2 values (`R2_BUCKET_NAME`
   is the worker bucket with the worker-write token; `R2_ASSETS_BUCKET_NAME` and `R2_ASSETS_ACCESS_KEY_ID` / `R2_ASSETS_SECRET_ACCESS_KEY` are the assets bucket with the worker-read token); the provider
   keys for the adapters that are switched on.
3. `docker compose -f docker-compose.prod.yml up -d`.

Check: the logs show `consuming queue ...` lines and `/health/ready` answers from inside the host. Then the end-to-end
check: from a phone or `curl`, register an account, upload one garment, and request an outfit suggestion. A job that
reaches `COMPLETED` proves Redis, R2, the worker and the signed callback together. (`pnpm rig:smoke` targets the local rig
only; it is not a production check.)

## 10. Last checks before calling it landed
- [ ] A verification email from a new account arrives in a real inbox, not only in spam.
- [ ] Mobile build points at `https://DOMAIN/api/v1` and signs in.
- [ ] `ORPHAN_SWEEP_MODE` is still `dry-run`; the logs show "judged N, would delete M". Switch to `delete` only after a few
      nights of counts that look right.
- [ ] `SENTRY_DSN` set (optional), and the Sentry project has "Prevent Storing of IP Addresses" on.
- [ ] Nothing in `.env.prod`, the deploy secrets or the worker's env file was ever pasted in a chat or an issue.
- [ ] `PROGRESS.md` has a dated line with what was verified and what was not; BL-062, BL-063 and BL-120 lose the
      `blocked-server-domain` label; the cards re-scoped to the local rig are repeated on the server (BL-103, BL-113,
      BL-121, BL-050, BL-065).

## If a step fails
- Stop; do not skip ahead. Each step's check is the precondition of the next.
- A failed migration leaves the previous API running (compose order). Fix forward with a new migration; never run a
  migration down against live data.
- A certificate that will not issue is almost always DNS (step 2) or port 80 blocked (step 1).
- Roll back with the workflow on the previous tag. A migration is not rolled back.

## Known gaps in this document
- The forced-command SSH key for the deploy user is recommended, not built (`docs/DEPLOYMENT.md`).
- No step covers WAL archiving; the recovery point is the 24 hours between dumps.
- Droplet B has no CI or automated deploy; its steps are manual.
- Nothing here has run on a host. Expect the first landing to find mistakes.
