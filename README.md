# Séréndeva

AI-powered digital wardrobe & fashion intelligence platform. Digitize your closet, generate a size-accurate 3D avatar, and get context-aware outfit recommendations — with a B2B layer for fashion brands (cross-vendor size mapping, catalog-based suggestions).

This repo (`serendeva-platform`) is the TypeScript monorepo: NestJS API, Next.js web (marketing landing page and the vendor portal, for vendors only; general users use the mobile app), Expo (prebuild) mobile app, and shared packages. The AI/Python worker and recommendation model live in a separate `serendeva-ai` repo.

See [`AGENTS/`](./AGENTS) for full project docs (architecture, tech stack, security, API design, database schema, repository management). [`PROGRESS.md`](./PROGRESS.md) tracks what's actually built vs. planned, and [`docs/PULL_REQUEST_TRACKER.md`](./docs/PULL_REQUEST_TRACKER.md) records PR dates and ownership.

---

## Startup Guide

### 0. Prerequisites (one-time)

- Node `>= 22` (`.nvmrc` pins the exact version — `nvm use`), pnpm `9.12.3` (`packageManager` field)
- Docker (for local Postgres + Redis)
- For mobile native builds: Xcode + CocoaPods (iOS), Android Studio/SDK (Android) — not required just to run `expo start`

```bash
pnpm install
cp .env.example .env                          # root
cp apps/api/.env.example apps/api/.env         # then fill in real values
cp apps/web/.env.example apps/web/.env
# apps/mobile has no .env — its env is APP_ENV-driven via app.config.ts (dev/staging/production)
```

### 1. Start infra (Postgres + Redis)

```bash
docker compose up -d
```

Dev-only convenience — both run in one container each, on `localhost`. Production uses Upstash Redis + a Postgres container the API alone reaches (see `AGENTS/SYSTEM_ARCHITECTURE.md` §2.3).

### 2. Database (first run, or after a schema change)

```bash
pnpm db:generate     # prisma generate
pnpm db:migrate       # prisma migrate dev
pnpm db:seed          # optional — seed data
```

### 3. Run the apps

`pnpm dev` (all scripts below) uses Turbo, so only the requested app(s) start — everything else in the workspace stays idle.

| Command | Starts |
|---|---|
| `pnpm dev` | **Everything** — API + Web + Mobile |
| `pnpm dev:api` | API only (`nest start --watch`, `:3001`) |
| `pnpm dev:web` | Web only (`next dev`, `:3000`) |
| `pnpm dev:mobile` | Mobile only (`expo start` — Metro bundler + QR) |
| `pnpm dev:api-web` | API + Web (no Mobile) |
| `pnpm dev:api-mobile` | API + Mobile (no Web) |
| `pnpm dev:web-mobile` | Web + Mobile (no API) |

If a Metro is already running on `:8081` (for example one you started with `pnpm dev:mobile` in another terminal), the mobile task says so and leaves it alone instead of failing, so the API and web keep running. A second API on `:3001` stops with "Port 3001 is already in use".

All `dev` tasks are **persistent** (they don't exit) and run in parallel in one terminal, interleaved output prefixed by package name. Ctrl+C stops all of them together.

For any other combination, pass Turbo filters directly:
```bash
pnpm turbo run dev --filter=@serendeva/api --filter=@serendeva/web --filter=@serendeva/mobile
```

### 4. Mobile — running on a device/simulator

`pnpm dev:mobile` starts Metro. From there:
- **Expo Go / dev client on a physical device:** scan the QR code Metro prints.
- **iOS Simulator:** press `i` in the Metro terminal, or `pnpm --filter=@serendeva/mobile ios` (needs the generated `ios/` project — see below).
- **Android Emulator:** press `a`, or `pnpm --filter=@serendeva/mobile android`.

`apps/mobile` uses the **Expo prebuild** workflow — `ios/` and `android/` are generated, gitignored build output, not hand-maintained source (`AGENTS/MOBILE_ARCHITECTURE.md` §9). Regenerate them after changing `app.config.ts`, adding a config plugin, or pulling someone else's native-affecting change:

```bash
pnpm --filter=@serendeva/mobile prebuild        # regenerate
pnpm --filter=@serendeva/mobile exec expo prebuild --clean   # wipe + regenerate
```

### 5. Everyday commands

```bash
pnpm build          # turbo run build — all apps
pnpm lint            # turbo run lint
pnpm typecheck        # turbo run typecheck
pnpm test              # turbo run test
pnpm format             # prettier --write .
```

Scope any of these to one workspace with Turbo's filter, e.g. `pnpm test --filter=@serendeva/api`.

### Ports & URLs (local dev defaults)

| Service | URL |
|---|---|
| API | http://localhost:3001 |
| API health check | http://localhost:3001/health |
| Web (landing page + vendor portal) | http://localhost:3000 |
| Mobile (Metro) | http://localhost:8081 |
| Postgres | localhost:5432 |
| Redis | localhost:6379 |

---

## Try it without a server: the local rig

One command starts the API, Postgres, Redis, a local S3 server and the AI worker on your machine (`docs/DEPLOYMENT.md`, "Local rig"; nothing here is a production setup).

```bash
# the AI repository must sit next to this one (the worker image is built from it)
git clone https://github.com/Serendeva/Serendeva-Platform
git clone https://github.com/Serendeva/Serendeva-AI
cd Serendeva-Platform
pnpm install
pnpm rig:up       # builds the images and waits until everything is healthy
pnpm rig:smoke    # checks it end to end: sign up, upload, a real worker round trip
pnpm rig:down     # stop it
```

Needs Docker with the compose plugin, Node 22.2 or later and `openssl`. The free QA tools (`pnpm qa:secrets`, `pnpm qa:api-fuzz`, `pnpm qa:load`, `pnpm qa:coverage`) are described in `docs/QA_TOOLS.md`.

## Licence, security and credits

- **Licence:** proprietary, all rights reserved (`LICENSE`). You may read the code; you may not reuse it without permission.
- **Security:** report a vulnerability privately; see [`SECURITY.md`](./SECURITY.md).
- **Contributing:** [`CONTRIBUTING.md`](./CONTRIBUTING.md).
- **Third-party data, fonts and models:** [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md). Weather data from the Norwegian Meteorological Institute (MET Norway), licensed CC BY 4.0.

### Known limits

- **The B2B side is a minimal slice.** A vendor can register, keep one API key, manage its catalog and read k = 20 analytics. What is not built, with what each piece needs: [`docs/B2B_BACKLOG.md`](./docs/B2B_BACKLOG.md).
- **2D try-on pictures are off.** `TRY_ON_ENABLED=false` (the default) makes `POST /avatar/try-on` answer `503 TRY_ON_UNAVAILABLE`, and the app says "Try-on pictures are not available yet." No worker renders them yet; turn the setting on only together with a worker handler for `avatar:render-try-on`.
