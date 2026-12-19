# Both repositories are public

- **Status:** done (repositories public since 2026-12-09); the items under "Not recorded" are still open
- **Card:** N1 (#265). **Date of this note:** 2026-12-15
- **Repositories:** `Serendeva-Platform` and `Serendeva-AI`

## Decision

- Both repositories are **public** (checked with `gh repo view --json visibility` on 2026-12-15).
- The licence stays **"Proprietary Software Licence, all rights reserved"** (decided 8 Dec 2026): people can read the code but have no right to reuse it. `LICENSE` in both repositories and the root `package.json` field (`UNLICENSED`) say the same; no new licence is applied. The workspace packages are private and carry no `license` field.
- Reason for going public: GitHub documents standard-runner Actions minutes as free on public repositories (the project had used most of its 2,000 private minutes), and branch rules and code scanning are available on the free plan for public repositories.

## What was checked and set

| Item | Result |
|---|---|
| Secret scan of the history | `pnpm qa:secrets` on the platform history (all branches, 739 commits, 2026-12-15): no findings beyond the 16 already read and recorded by fingerprint in `.gitleaksignore` (made-up keys in tests). The AI repository: no leaks (56 commits, 8 Dec) |
| Secret scanning with push protection | **enabled** on both repositories (2026-12-15) |
| Private vulnerability reporting | **enabled** on both (2026-12-15); `SECURITY.md` tells people to use it |
| CodeQL (default setup) | **configured** on both (2026-12-15): JavaScript/TypeScript and Actions for the platform, Python and Actions for the AI repository |
| Branch rules on `main` and `develop` | active in both repositories: a pull request needs one approval from the code owner (`.github/CODEOWNERS`), stale approvals are dismissed, force-push and branch deletion are blocked; organisation owners can still merge with an override (set up 2026-12-15) |
| Deploy secrets | none are stored in either repository; the `DEPLOY_ENABLED` variable is `false`, so a tag deploys nothing |
| Committed images | the current tree holds only three files, `apps/web/public/landing/` (the marketing photographs); the AI repository holds none. Their source and licence are **not recorded** (see below) |
| Workflows | no `pull_request_target`, no self-hosted runner |
| Public-facing files | `SECURITY.md`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md` and a README with the rig quick start and the licence line, in both repositories |

## Not recorded (needs a person's answer)

1. **Who may be named in commits.** Seven author e-mail addresses (five personal, two GitHub noreply) are in the platform history and one more in the AI history; they are public now. A team member can switch to their GitHub noreply address for future commits; old commits stay as they are unless the history is rewritten (not done).
2. **The client or supervisor.** Whether anything blocks a public repository was to be asked in one message; no answer is recorded.
3. **The landing photographs.** Their source and licence must be written into `THIRD_PARTY_NOTICES.md`.
4. **The PDF requirements document** (`Serendeva - SRS-3.pdf`) is committed; confirm it may be public.

## Consequences

- The security audit notes in `docs/` describe known weaknesses and are public: keep them current. Open items are listed in `docs/SECURITY_REVIEW_2026-11.md`.
- The project board and its notes stay private; issues, pull requests and comments are public.
