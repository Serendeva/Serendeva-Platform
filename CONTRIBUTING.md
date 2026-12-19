# Contributing

This repository is published so that people can read the code. It is licensed **"all rights reserved"** (see `LICENSE`): outsiders cannot reuse it, and pull requests are written by the project team. If you are on the team, this is how we work.

## Get it running

See the **Startup Guide** in `README.md` (Node 22, pnpm, Docker) or run the whole stack on one machine with the local rig (`docs/DEPLOYMENT.md`, "Local rig").

## Before you change code

- Read `PROGRESS.md` (what exists today) and the part of `AGENTS/` that covers your change. `AGENTS/CODE_STANDARDS.md` and `AGENTS/AGENT_GUIDELINES.md` hold the rules.
- The two repositories (`Serendeva-Platform`, `Serendeva-AI`) share no code; they meet at the queue contract in `packages/types`. A change to a job payload is a **contract change**: bump `CONTRACT_VERSION`, regenerate the schema and tell the AI repository (`AGENTS/REPOSITORY_MANAGEMENT.md` §6).

## Workflow

1. Branch from `develop`: `<type>/SEV-<issue>-<short-summary>` (`feat`, `fix`, `docs`, `chore`, `ci`).
2. Write the test first and watch it fail; keep each change small (a pull request is at most 2,000 changed lines, and CI checks it).
3. Run `pnpm lint`, `pnpm typecheck` and `pnpm test` (the API tests need Postgres and Redis). For the mobile app also `pnpm --filter @serendeva/mobile bundle:check`.
4. Commit with Conventional Commits (`feat(scope): subject`); stage explicit paths; never commit `.env` files or secrets.
5. Update `PROGRESS.md` (a dated changelog line) and the docs you changed. Tick a box only when the work is done **and** verified.
6. Open a draft pull request into `develop`, fill in the template (including **How it was verified** and **Not verified**), and mark it ready when your own checks pass. `develop` and `main` are protected: a change needs one approval from the code owner.

## Security

Report vulnerabilities privately; see `SECURITY.md`.
