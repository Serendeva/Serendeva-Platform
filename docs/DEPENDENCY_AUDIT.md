# Dependency audit and triage (BL-139)

SECURITY.md 6.4 promises `pnpm audit` in CI and automated dependency updates. `docs/SECURITY_REVIEW_2026-11.md` finding 1
found neither. This file says what now exists, what the first scan found on 2026-11-30, and what was decided about each
finding.

## What exists

| Piece | File | What it does |
|---|---|---|
| Weekly audit | `.github/workflows/dependency-audit.yml` | Mondays 04:17 UTC and on demand: `pnpm audit --prod --audit-level critical`. Fails on any critical advisory in production dependencies, and when the registry does not answer (a green run must mean "audited") |
| Version updates | `.github/dependabot.yml` | npm weekly, one grouped PR for minor and patch bumps, at most 2 open; GitHub Actions monthly. Targets `develop`. No major bumps (a person decides those), and no Expo, React or React Native bumps (they move together with an Expo SDK) |
| Accepted advisories | root `package.json`, `pnpm.auditConfig.ignoreGhsas` | One entry today, with its reason below |

**Neither file is live until it reaches `main`.** GitHub runs scheduled workflows and reads `dependabot.yml` only from the
default branch, which is `main`. Merging to `develop` changes nothing on its own; promoting `develop` to `main` (BL-126,
which needs the owner's explicit ask) switches both on. The audit workflow also runs on a pull request that edits it, which
is how it is proved before promotion.

**Cost.** Dependabot PRs start CI runs (free since the repositories became public on 2026-12-09; about 20 billed minutes
each before that), so the grouping and the caps now protect reviewers' time, not minutes. The audit itself
needs no install and took **19 seconds** on GitHub (job 141677034802 of PR #242). The same command took 41 minutes on the
maintainer's workstation while it was busy, so a slow local run says nothing about the workflow.

## The first scan (2026-11-30)

Two views of the same lockfile, which do not match exactly:

- GitHub's Dependabot alerts (they describe `main`'s lockfile, which is behind `develop`): **177 open**, 155 in runtime
  scope and 22 in development scope. Runtime-scope high or critical: **75 alerts in 25 packages**.
- `pnpm audit --prod` on `develop`: 5 critical, 77 high, 59 moderate, 14 low (1311 dependencies).

Where a package ships was read with `pnpm why -r --prod <package>` on `develop`. "Installed" is the version `pnpm why`
shows there. List the runtime high and critical alerts again with:

```sh
gh api 'repos/Serendeva/Serendeva-Platform/dependabot/alerts?state=open&per_page=100' --paginate \
  -q '.[] | select(.dependency.scope=="runtime" and (.security_advisory.severity=="high" or .security_advisory.severity=="critical")) | [.dependency.package.name, .security_advisory.ghsa_id, .security_advisory.severity] | @tsv'
```

### A. Ships in a server image: fix (separate PRs, not part of BL-139)

| Package | Where | Installed | Worst finding | Fixed in | Note |
|---|---|---|---|---|---|
| `next` | web | 15.5.20, **now 15.5.29** | 3 **critical** (unauthenticated RCE in the image optimizer for SVG and AVIF, and on Windows hosts), 4 high (SSRF, denial of service) | 15.5.28 | The landing page uses `next/image`, so treat the image-optimizer finding as live. A patch bump inside `^15`. **Fixed 2026-12-07** (`fix/SEV-0-critical-advisories`): the range is now `^15.5.29`, and the web copy of `sharp` moved to 0.35.6 with it. |
| `proxy-addr` | API (through Express) | 2.0.7, **now 2.0.8** | 1 **critical**: IP spoofing through an IPv4-mapped IPv6 trust subnet | 2.0.8 | The API sets `trust proxy` to a hop count (`apps/api/src/config/trust-proxy.config.ts`), not a subnet list, which probably does not reach the flawed code. Not tested. **Fixed 2026-12-07** with the override `proxy-addr@<2.0.8` -> `^2.0.8` in the root `package.json` (Express asks for `^2.0.7`, so the lockfile alone was enough, but the override keeps an old copy from coming back). |
| `cross-spawn` | Prisma's dev tooling (`@prisma/dev` through `foreground-child`), `cross-env` (through `argon2`'s build step), React Native tooling | 7.0.6, **now 7.1.2** | 1 **critical**: command injection on Windows when spawning batch files | 7.1.0 | **New since the 2026-11-30 triage.** The advisory is about Windows; the images are Linux and none of these paths runs while a request is served (reasoned from the advisory title and the paths, not tested). **Fixed 2026-12-07** with the override `cross-spawn@>=7.0.0 <7.1.0` -> `^7.1.0`. |
| `multer` | API uploads | 2.2.0 | 4 high denial of service (field names, aborted uploads, a pending `fileFilter`) | 2.5.0 | Comes in through `@nestjs/platform-express`; needs a Nest update or a `pnpm.overrides` entry |
| `body-parser` | API | n/a | high denial of service (trailing bytes after a compressed body) | 1.20.9 / 2.4.0 | Same route as `multer` |
| `sharp` | API, web | API 0.35.3, web 0.34.5 | 3 high (libvips, libheif, librsvg) | 0.35.5 | API: a patch bump inside `^0.35.3`. Web's copy comes with `next`; it needs the `next` bump or an override |
| `zod` | API, web, mobile, shared packages | 3.25.76 | high: memory exhaustion on oversized constrained collections | 4.6.6 (a major) | A decision, not a bump: Zod 4 touches five workspaces. Until then rely on the request body size limits |
| `brace-expansion`, `js-yaml`, `postcss`, `nanoid`, `source-map-js` | build and transitive | | high denial of service or path issues | patch releases | Ride along with a lockfile refresh or the grouped Dependabot PR |

### B. In the API's dependency tree but not on a request path: accept for now

`effect`, `mysql2`, `deepmerge-ts`, `hono`, `@hono/node-server` (Prisma 7 tooling), and `fast-uri` (through
`@sentry/nestjs` -> its bundler plugin -> webpack -> `ajv`, and through Prisma's dev tooling). They are used by
`prisma migrate`, configuration loading or a build step, not while serving a request; `mysql2` is not used at all (the
database is Postgres). Revisit when Prisma or `@sentry/nestjs` is bumped. These advisories do not gate the weekly run
(see below).

### C. Mobile build and dev-server tooling: accept until the Expo SDK is upgraded

`@xmldom/xmldom` (19 high alerts), `node-forge` (7 high alerts; `GHSA-86w9-cpqp-85rv` has no fixed version), `joi`, `decode-uri-component`,
`launch-editor`, `compression`, and the Expo CLI's copy of `body-parser`. They reach `apps/mobile` through `expo` and the
React Native CLI, which run on developer machines and EAS builders. They are not part of the JavaScript bundle that runs on
a phone. **That is reasoned from the dependency paths, not proved by scanning the bundle.** They are fixed by the next
Expo SDK upgrade, not by Dependabot (it is told to leave Expo and React Native alone).

**`shell-quote` (critical, `GHSA-pqg4-j6r4-53mv`) is the one accepted advisory the gate would otherwise trip on.**
It is installed as 1.10.0 (fixed in 1.11.0) only through `launch-editor` and `react-devtools-core`, that is, React Native's
developer tooling. It is listed in `pnpm.auditConfig.ignoreGhsas` so the weekly run reports the criticals that matter.
Remove the entry when the Expo SDK upgrade brings 1.11.0.

### D. Development only

`vite`, `vitest` (critical: file read through the Vitest UI server), `tinypool` (two critical prototype-pollution
advisories) and `browserslist` have no production path (`pnpm why --prod` finds none), so `pnpm audit --prod` does not report them. The
weekly Dependabot PR bumps them within their major. Nothing here runs in a deployed image.

### Not triaged one by one

The remaining medium and low runtime alerts and the 22 development-scope alerts. The grouped Dependabot PR is how they get
fixed; read its changelog when it arrives.

## Decisions

1. **The gate is `critical` on production dependencies today.** It will be red from the first scheduled run, because of
   the three critical `next` advisories, the `proxy-addr` one and the `cross-spawn` one in table A. That was the true
   state, not a fault of the workflow. The three bumps landed on 2026-12-07; whether the run is green is in "Verified" below.
2. **Move the gate to `high` after table A is clear.** Then add the accepted high advisories of tables B and C to
   `pnpm.auditConfig.ignoreGhsas`, each with a line here saying why. Do not add one without a reason in this file.
3. **A pull request that edits the workflow does not fail on existing findings** (`continue-on-error` for the
   `pull_request` event only). The scheduled run is never lenient.
4. **Still open: SECURITY.md 6.4 says deploys are blocked on critical findings.** The weekly run reports; it does not
   stop a deploy. Adding the same audit to `deploy-api.yml` and `deploy-web.yml` is a separate change and is not made here.

## Follow-ups (each its own PR)

1. ~~Bump `next` to 15.5.28 (removes the three web criticals).~~ Done 2026-12-07 (15.5.29).
2. `proxy-addr` is done (2026-12-07). Still open: `multer`, `body-parser` and the API's `sharp` (a Nest update or overrides), then check the API image still builds
   with `docker/check-deployed-deps.cjs`.
3. Decide on Zod 4.
4. Switch the gate to `high` (decision 2).
5. Add the audit to the deploy workflows (decision 4), once it runs fast enough to sit in a deploy.

## Verified

- The workflow ran on GitHub on PR #242: 19 seconds, 155 findings (14 low, 59 moderate, 77 high, 5 critical), the same
  counts as the local scan. It listed 4 critical advisories (three for `next`, one for `proxy-addr`) and not
  `shell-quote`, so `pnpm.auditConfig.ignoreGhsas` filters as intended with pnpm 9.12.3 (the summary line still counts
  the ignored one, which is why it says 5).
- The step failed on those criticals, and the pull request stayed unblocked (`continue-on-error` for that event).
- 2026-12-07, after the three bumps: the audit step found no critical row (workflow run 47689404423 by hand on `fix/SEV-0-critical-advisories`, and the `audit` check of PR #254, both green). The first manual run, 47689232446, had the same clean audit step but the job was red for the cache reason below.
- 2026-12-07, run by hand on `fix/SEV-0-critical-advisories`: the audit step passed (no critical row; the summary's "1 critical" is the ignored `shell-quote`), but the job was red because `actions/setup-node@v5` tried to save a pnpm cache after a job that installs nothing. The workflow now sets `package-manager-cache: false`.

## Not verified

- The scheduled trigger (it fires only from `main`).
- That `dependabot.yml` is accepted and opens the PRs described (GitHub reads it from `main` only).
- Exploitability of any finding. The "ships in" column comes from dependency paths, not from running the code.
