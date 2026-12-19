# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** (private vulnerability reporting is switched on for this repository). Include what you found, where (file, route or screen), the steps to reproduce it, and what you think an attacker could do.

We read every report and will reply on a best-effort basis. Please give us a reasonable time to fix the problem before you write about it in public.

## What is, and is not, running

This is a student industry project. There is **no production service** and no bug bounty. The platform runs on a developer's machine (the "local rig", see the README). A report is most useful when it is about the code in this repository: the API (`apps/api`), the web app (`apps/web`), the mobile app (`apps/mobile`), the shared packages and the Docker and CI files.

Please do not run scans or load tests against any host that is not your own copy of the rig.

## What we already do

- Secret scanning with push protection, Dependabot alerts and CodeQL are enabled on this repository.
- `pnpm qa:secrets` scans the whole git history for committed secrets; `pnpm qa:api-fuzz` fuzzes the API on the local rig.
- The design and the known gaps are written down: `AGENTS/SECURITY.md` (the security design), `docs/SECURITY_AUDIT_2026-10.md` and `docs/SECURITY_REVIEW_2026-11.md` (what was reviewed and what is open), `docs/DEPENDENCY_AUDIT.md` (dependency advisories).

## Supported versions

Only the `develop` branch is maintained.
