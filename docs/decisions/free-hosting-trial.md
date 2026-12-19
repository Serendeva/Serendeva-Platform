# Free Hosting Trial (N2): Stay on the Local Rig for Now

**Status:** Accepted (2026-12-20), recorded on the owner's instruction to close card N2 (#266). The owner can reopen it.
**Date:** 2026-12-20
**Decider:** Dimath (owner of N2)
**Context:** `serendeva-platform` and `serendeva-ai`. No paid server will be bought. N2 asked whether one free VM can run the API, the worker, Postgres and Redis, or whether the demo stays on the rig. It was time-boxed to two days in W6 and said that "rig only" is an acceptable answer. The standing decision is `no-server-local-rig-fallback.md` (2026-11-19).

---

## Decision

**Stay on the local rig (BL-134) as the demo and acceptance environment.** The free-VM trial was not run.

Why it was not run:
- Step 1 of the card needs an Oracle Cloud account. Opening one means an identity check with a payment card, and only the owner can do that. Nothing in this repository or in the agents' tools opens, pays for or logs in to a cloud account.
- No other free option on the card can carry the worker: a 1 GB machine is too small (the worker alone peaks near 971 MB with FashionCLIP, `docs/decisions/0001-phase-1-providers-and-dependencies.md` in the AI repo), and a free Redis with a monthly command cap does not fit BullMQ, which polls all the time.

What this note does **not** claim: no vendor page was re-read for it. The allowances quoted on the card (Oracle's Ampere A1 size, Neon, Upstash, Vercel Hobby terms) were read on 2026-12-08 and are unverified today; re-read them before relying on any number.

## Consequences

- The demo is a laptop run (`pnpm rig:up`), as before. Phones reach the API over the local network only.
- BL-063, BL-062 and BL-120 keep the `blocked-server-domain` label and stay open; they are not revived as free-host cards.
- The server halves of BL-065 (real-server latency numbers) and BL-066 (items that need a running server, listed in `docs/SECURITY_REVIEW_2026-11.md`) stay unverified.
- N3, the demo kit, becomes the way to show the project without a server.

## Revisit when

The owner opens an Oracle Always Free account (or names another free host). Then run the two-day trial from the N2 card (check the live allowance, run the production compose from `docs/DEPLOYMENT.md`, run the rig smoke script from a phone on mobile data) and write a note that supersedes this one.
