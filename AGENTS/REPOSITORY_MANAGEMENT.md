# Séréndeva — Repository Management & Maintenance

> How the Séréndeva GitHub organisation is structured, branched, reviewed, versioned, released, and kept healthy across its **two repositories**. This is the source of truth for Git/GitHub workflow. Coding conventions and commit types live in [`CODE_STANDARDS.md`](./CODE_STANDARDS.md); this document governs *repositories and their lifecycle*.

---

## 1. Repository Topology

Séréndeva runs on **two repositories** under one GitHub organisation (`serendeva`): one for the TypeScript platform, one for everything AI/Python. This keeps the two incompatible runtimes and deploy targets cleanly separated without over-fragmenting a small team.

| Repository | Contents | Language | Deploys to |
|---|---|---|---|
| **`serendeva-platform`** *(this repo)* | Turborepo monorepo: NestJS core API, Next.js web (marketing landing page and the vendor portal, for vendors only; general users use the mobile app), React Native/Expo mobile, shared packages (incl. the **contract schemas**), Prisma schema, IaC folder | TypeScript | Droplet A (App) |
| **`serendeva-ai`** | **All AI/Python**: the **worker** (background removal, classification, body landmarks, 3D mesh, size estimation) **and** the **FIM** (Fashion Intelligence Model — training + inference) | Python | Droplet B (AI Worker) `+` optional GPU/FIM host |

**Why two repos (not one mega-repo, not five):**

- **Different runtimes & deploy targets** — TS backend and Python AI have incompatible toolchains, CI images, and hosts. One repo per runtime is the natural seam.
- **The platform monorepo earns its keep** — API + web + mobile + shared packages all share the TS toolchain, so they belong together.
- **The AI repo keeps Python together** — the worker and FIM share linters, test setup, and CI image, and the worker already calls the FIM in-process. Splitting them now would add a network contract for no benefit.
- **Small-team overhead** — fewer repos = fewer branch-protection setups, secret stores, and sync points to babysit.

**Things that are folders/packages, not their own repos:**

| Concern | Where it lives | Promote to its own repo when… |
|---|---|---|
| **Cross-repo contract** (job payload / callback schemas) | `serendeva-platform/packages/types` (Zod → JSON Schema, generated Pydantic for the AI repo) | never really needs to — it's tiny and owned by the platform |
| **Infrastructure as Code** | `serendeva-platform/infra/` (or a `.github` org repo for reusable workflows) | infra grows complex or needs separate access control |
| **FIM (recommendation model)** | `serendeva-ai/services/fim/` | **you sign your first external FIM licensee**, or training/IP access must be walled off from the CV worker code |

> **Golden rule:** the two repos are coupled **only** through the **contract schemas** (owned by `serendeva-platform`), **Upstash Redis** (queue), and **Cloudflare R2** (assets). Neither repo imports the other's source.

---

## 2. Branching Strategy

Both repos use the **same** model so contributors never context-switch. It is the trunk-friendly GitFlow-lite from [`CODE_STANDARDS.md`](./CODE_STANDARDS.md) §7.1.

```text
main            ← always deployable; protected; tagged for releases
  └── develop   ← integration branch; CI must be green
        ├── feature/SEV-123-short-description
        ├── fix/SEV-456-short-description
        ├── chore/SEV-789-short-description
        └── perf/SEV-012-short-description
release/vX.Y.Z  ← cut from develop to stabilise a release, merged to main + back to develop
hotfix/vX.Y.Z   ← branched from main for urgent prod fixes, merged to main + develop
```

| Rule | Standard |
|---|---|
| **Branch prefixes** | `feature/`, `fix/`, `chore/`, `perf/`, `refactor/`, `docs/`, `hotfix/`, `release/` |
| **Branch naming** | `<type>/<issue-key>-<kebab-summary>` — always reference the tracking issue |
| **Base branch** | Feature/fix branches off `develop`; hotfixes off `main` |
| **Lifespan** | Short-lived (≤ 3–4 days). Long-lived branches are a smell — split the work. |
| **Never** | Commit directly to `main` or `develop`. Force-push to shared branches. |
| **Sync** | Rebase your branch on `develop` before opening/refreshing a PR (keep history linear). |

> A small team may collapse `develop` into pure trunk-based (`main` + short feature branches + feature flags) if release trains prove too heavy. Pick one model **per repo** and document it in that repo's `CONTRIBUTING.md`.

---

## 3. Branch Protection Rules

> **Status (2026-12-09): not enforced, but now possible.** On 2026-11-14 the org was on the GitHub free plan with private repos, which refused branch protection and rulesets (HTTP 403 "Upgrade to GitHub Pro"), and the owner accepted running without enforcement. Both repositories became public on 2026-12-09, and the API no longer refuses (`GET .../branches/develop/protection` answers 404 "Branch not protected"). A disabled ruleset named "PR rule" exists on `serendeva-platform`; nothing is enabled yet, which is the owner's decision. The rules below are therefore a **team convention**, kept by discipline: no direct pushes to `develop` or `main`, PRs only, draft until local checks pass. Revisit when the org moves to a paid plan; the same upgrade also unlocks environment protection for the deploy workflows (`docs/DEPLOYMENT.md`).

Configure on `main` **and** `develop` in **both** repos (Settings → Branches) once the plan allows it:

- ✅ Require a pull request before merging — **no direct pushes**.
- ✅ Require **≥ 1 approval** (≥ 2 for `main` on release PRs); dismiss stale approvals on new commits.
- ✅ Require review from **Code Owners** (see §5).
- ✅ Require **status checks to pass**: `lint`, `type-check`, `test`, `build`, plus `contract-check` (see §6).
- ✅ Require branches to be **up to date** before merging.
- ✅ Require **conversation resolution** before merging.
- ✅ Require **signed commits** (recommended) and **linear history** (squash or rebase merges only).
- 🚫 Block force-pushes and branch deletion on `main`/`develop`.
- 👑 Include administrators (no bypassing your own rules).

**Merge method:** default to **Squash and merge** (one clean, conventional commit per PR → clean changelog). Use **Rebase** for release/hotfix back-merges. Disable plain merge commits.

---

## 4. Commits

Follow **Conventional Commits** exactly as defined in [`CODE_STANDARDS.md`](./CODE_STANDARDS.md) §7.2 (`feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `perf`, `ci`). Enforced by **commitlint** via a Husky `commit-msg` hook and re-checked in CI.

- Scope = the affected module/service: `feat(wardrobe): ...` (platform), `fix(worker/garment): ...` / `feat(fim): ...` (ai).
- Breaking changes: append `!` and a `BREAKING CHANGE:` footer → drives a **major** version bump (§7).
- Keep the AI co-author trailer required by org policy on agent-authored commits.

---

## 5. Pull Requests

| Requirement | Standard |
|---|---|
| **Title** | Conventional-commit format (becomes the squash commit) |
| **Description** | `.github/PULL_REQUEST_TEMPLATE.md`: **What / Why / How**, screenshots/clips for UI, and **contract impact** (does this change a job payload? see §6) |
| **Size** | ≤ 2000 changed lines (excluding lockfiles and generated files); split larger work along task boundaries so each PR stays reviewable |
| **Linked issue** | `Closes #NNN` — every PR traces to an issue |
| **Checks** | All CI green (lint, type-check, test, build, contract-check) |
| **Reviews** | ≥ 1 approval, incl. required Code Owner |
| **Draft first** | Open as **Draft** while WIP; mark ready only when CI passes locally |
| **Self-review** | Author reviews their own diff before requesting review |

**`CODEOWNERS`** auto-requests reviewers.

`serendeva-platform/.github/CODEOWNERS`:

```text
*                       @serendeva/maintainers
/apps/api/              @serendeva/backend
/apps/web/              @serendeva/frontend
/apps/mobile/           @serendeva/mobile
/packages/database/     @serendeva/backend @serendeva/leads
/packages/types/        @serendeva/leads        # contract schemas — cross-repo impact
/AGENTS/                @serendeva/leads
```

`serendeva-ai/.github/CODEOWNERS`:

```text
*                       @serendeva/ai
/services/worker/       @serendeva/ai
/services/fim/          @serendeva/ai @serendeva/leads
/shared/                @serendeva/leads        # touches the contract boundary
```

---

## 6. Cross-Repo Contract Management *(the one boundary that matters)*

The API (TS, `serendeva-platform`) and the AI worker (Python, `serendeva-ai`) live in different repos but **must agree on the shape of every BullMQ job payload and callback body**. A mismatch = silent runtime failures across a host boundary. There is exactly **one** such boundary — manage it as a **versioned contract**, never by copy-paste.

> The worker ↔ FIM boundary is **internal** to `serendeva-ai` (in-process call), so it needs no network contract — just ordinary typed Python interfaces.

### 6.1 Single source of truth

- The contract is authored **once** in `serendeva-platform/packages/types` as **Zod schemas** (the same schemas the API already validates against): every job payload (`garment:process`, `avatar:generate`, `outfit:recommend`, …), every result/callback body, and shared enums (`GarmentCategory`, `JobStatus`, …).
- CI in `serendeva-platform` generates language-neutral **JSON Schema** from those Zod schemas (`zod-to-json-schema`) and publishes it as a versioned artifact (GitHub Packages/Release asset).
- `serendeva-ai` consumes that artifact and generates **Pydantic models** from the JSON Schema (`datamodel-code-generator`), pinned to an exact version. Nobody hand-writes the payload type on either side.

### 6.2 Versioning the contract (SemVer)

| Change | Bump | Rule |
|---|---|---|
| Add an **optional** field / new job type | **minor** | Backward-compatible; safe to roll out either side first |
| Tighten/rename/remove a field, change a type | **major** | Breaking; requires the rollout dance below |
| Doc/comment only | **patch** | — |

- **Additive-only is strongly preferred.** Producers tolerate unknown fields; consumers tolerate missing optional fields.
- Every payload carries a `contractVersion` string (see [`API_DESIGN.md`](./API_DESIGN.md) §10a) so both sides can assert compatibility and log mismatches.

### 6.3 Rollout order for a breaking (major) contract change

1. Release the contract `vNext` with the new schema **and keep the old fields** (deprecate, don't delete).
2. Update the **consumer** side to read both old + new (worker for job payloads; API for callbacks).
3. Update the **producer** side to emit the new shape.
4. Drain in-flight jobs on the old shape (BullMQ); confirm no old-version traffic.
5. Ship a follow-up contract release that removes the deprecated fields.

> A `contract-check` CI job in **both** repos fails the build if the pinned contract version is behind the latest **major**, so drift is caught in the PR, not in production.

---

## 7. Versioning & Releases

- **Each repo versions independently** with **SemVer** (`MAJOR.MINOR.PATCH`) and its own Git tags (`vX.Y.Z`). No global platform version.
- **Tags → GitHub Releases.** Every production deploy corresponds to a tagged release with generated notes.
- **Changelogs** are generated from Conventional Commits (`changesets` for the TS monorepo; `git-cliff` or `release-please` for the Python repo). Never hand-maintain `CHANGELOG.md`.
- **Release cadence:** ship `develop → main` on a predictable train (e.g. weekly) plus `hotfix/*` as needed. The AI repo may release more often; that's fine — it's decoupled.
- **Pre-releases:** `-rc.N` / `-beta.N` suffixes off `release/*` branches for staging validation.
- **Mobile app** additionally follows store versioning: bump the Expo runtime version + build number; ship JS-only changes via **EAS Update (OTA)** and native changes via a store submission.

---

## 8. CI/CD (per repo)

Each repo owns its pipeline; shared logic can live in **reusable workflows** (a `.github` org repo) to avoid copy-paste.

**`serendeva-platform` (`.github/workflows/`):**

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | PR / push | Turbo-cached `lint → type-check → test → build`, `pnpm audit`, generate + validate contract JSON Schema |
| `publish-contracts.yml` | tag `v*` | Generate JSON Schema from Zod → publish versioned artifact for `serendeva-ai` |
| `deploy-api.yml` | tag `v*` on `main` | Build `api` image → push to registry → deploy to **Droplet A** |
| `deploy-web.yml` | tag `v*` on `main` | Build `web` image → deploy to **Droplet A** |
| `mobile-release.yml` | manual / tag | EAS build & submit / OTA update |

**`serendeva-ai` (its own repo):**

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | PR / push | `ruff` + `mypy` + `pytest`, `pip-audit`, `contract-check` (pinned schema version) |
| `deploy-worker.yml` | tag `v*` on `main` | Build worker image (`Dockerfile.worker`) → deploy to **Droplet B** |
| `deploy-fim.yml` | tag `v*` / manual | Build FIM image (`Dockerfile.fim`) → deploy to FIM host (own box only when justified) |

**Deployment principles:**

- **Immutable images**, tagged by Git SHA + semver; roll back = redeploy previous tag.
- **Migrations** (`prisma migrate deploy`) run as a gated step in `deploy-api.yml`, tested first against a **throwaway Postgres** (CI service container / staging) (see [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md) §5).
- **Zero-downtime**: health-checked container swap behind Nginx (Droplet A); the worker drains its BullMQ jobs before the old container exits (Droplet B).
- **Secrets** injected from GitHub Environments at deploy time — never baked into images.

---

## 9. Environments & Secrets

- **Environments** per repo: `development`, `staging`, `production` (Settings → Environments), with required reviewers on `production`.
- **Secret stores are per-repo and isolated.** The only secrets shared across the two repos are the necessarily-shared ones — `UPSTASH_REDIS_URL`, `R2_*` (scoped), and `INTERNAL_SERVICE_SECRET`. Everything else stays within its repo. See [`SECURITY.md`](./SECURITY.md) §6.
- **Never commit `.env`.** `.env.example` is committed and kept current. Team secret sharing via Doppler / 1Password, not chat.
- **Rotate** shared tokens on any team change; keep the rotation runbook in `serendeva-platform/infra/`.

---

## 10. Issues & Project Management

- **One org-level GitHub Project** (board) spanning both repos — a single backlog even though code is split. Issues carry a repo label so the board stays legible.
- **Issue key `SEV-NNN`** ties branches, PRs, and commits together (mirror your tracker key if using Linear/Jira).
- **Issue templates** in `.github/ISSUE_TEMPLATE/`: `bug_report.md`, `feature_request.md`, `contract_change.md` (forces you to think through the platform↔ai impact), `chore.md`.
- **Labels (shared taxonomy across both repos):**
  - Type: `type:bug`, `type:feature`, `type:chore`, `type:docs`, `type:security`
  - Priority: `p0-critical` … `p3-low`
  - Area: `area:api`, `area:web`, `area:mobile`, `area:worker`, `area:fim`, `area:contracts`, `area:infra`
  - Status: `blocked`, `needs-design`, `good-first-issue`
  - Cross-repo: `cross-repo` (touches the contract — link the sibling issue)
- **Milestones** track releases (`v1.0.0`) and stages (`Stage 1 — MVP`, `Stage 2 — B2B`).

---

## 11. Dependency & Security Maintenance

- **Automated updates:** Renovate (preferred) or Dependabot in both repos, grouped by ecosystem, auto-merging patch/minor when CI is green.
- **Audits in CI:** `pnpm audit` (platform) / `pip-audit` (ai) block merges on **critical** vulnerabilities.
- **Static analysis:** enable **CodeQL** on both repos; **secret scanning + push protection** org-wide.
- **Lockfiles committed and integrity-checked** (`pnpm-lock.yaml`; `uv.lock`/pinned `requirements.txt`).
- **Cadence:** a monthly "maintenance day" — clear the Renovate backlog, bump base images, prune dead deps.

---

## 12. Documentation Sync Across Repos

- The **`AGENTS/` docs in `serendeva-platform` are the platform source of truth** for architecture, security, and the cross-repo contract.
- `serendeva-ai` keeps a **focused README + `CONTRIBUTING.md`** describing *its* internals (worker + FIM), and **links back** to these `AGENTS/` docs rather than duplicating them.
- When a change spans both repos (e.g. a new job type), the PR that changes the contract **must** update `AGENTS/SYSTEM_ARCHITECTURE.md` and this document in the same release.
- **ADRs** (`docs/adr/`) record cross-repo decisions; reference the ADR number in the PR.

---

## 13. Repository Hygiene & Maintenance Cadence

| Cadence | Task |
|---|---|
| **Per PR** | Delete the source branch on merge (auto-enabled); resolve all threads |
| **Weekly** | Cut the release train; triage new issues; review stale/long-lived branches |
| **Monthly** | Maintenance day (deps, base images, audit backlog); prune merged/stale branches; review access |
| **Quarterly** | Rotate shared secrets; review branch-protection & CODEOWNERS; archive dead repos; disaster-recovery drill (restore the latest Postgres backup + R2 to staging) |

- **Housekeeping settings** (both repos): auto-delete head branches, disallow merge commits, require conversation resolution, restrict who can create/delete branches.
- **Archive, don't delete** repos that are retired — preserves history and links.

---

## 14. Access Control

- **GitHub Teams** map to function: `@serendeva/leads`, `@serendeva/backend`, `@serendeva/frontend`, `@serendeva/mobile`, `@serendeva/ai`, `@serendeva/maintainers`.
- **Least privilege:** `write` for contributors, `maintain` for leads, `admin` only for org owners.
- **Outside collaborators** (e.g. vendor integration partners) get repo-scoped, time-boxed access — never org membership.
- **2FA required** org-wide.

---

## 15. "Healthy Repo" Checklist

A repo is in good standing when all of these are true:

- [ ] `README.md` (what it is, how to run, env vars) + `CONTRIBUTING.md` (branching model for *this* repo)
- [x] `LICENSE`, `CODEOWNERS`, `.github/` templates (PR + issue) present _(platform; the AI repo has `LICENSE` only)_
- [ ] Branch protection on `main` + `develop` with required checks _(blocked by the free plan; accepted for now, 2026-11-14)_
- [ ] CI green on `develop`; deploys gated behind tags
- [ ] Conventional commits enforced (commitlint) + generated changelog
- [ ] Renovate/Dependabot + CodeQL + secret scanning enabled
- [ ] `.env.example` current; no secrets committed
- [ ] Pinned contract version (if it produces/consumes jobs) + `contract-check` in CI
- [ ] Links back to the `AGENTS/` docs; no duplicated architecture prose
