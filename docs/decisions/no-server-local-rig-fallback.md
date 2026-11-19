# No Server, Domain or Budget Yet: Demo and Acceptance on the Local Rig

**Status:** Accepted (2026-11-19)
**Date:** 2026-11-19
**Decider:** Dimath (owner of BL-136, #226)
**Context:** `serendeva-platform` and `serendeva-ai`. No server, domain or hosting budget exists, and none has been chosen. BL-136 asked for either a purchase date or a no-server demo path, and set the end of W4 (6 Dec 2026) as the point where the fallback becomes mandatory.

---

## Decision

Take the fallback now. Until the owner decides otherwise, demonstration and acceptance run on the **local rig** (BL-134): API, Postgres, Redis and the AI worker on one machine, against the `serendeva-staging` R2 bucket. See `docs/DEPLOYMENT.md` ("Local rig").

- **No server, domain or monthly budget is chosen.** Provider, size, budget, domain and billing owner are still open. This note does not pick them.
- **No tunnel.** Exposing the machine to the internet is a separate decision the owner must approve; nothing here sets one up.
- Work that needs a real server or domain keeps the `blocked-server-domain` label and is resumed, not closed: BL-063 (staging deploy), BL-062 (first deploy through the workflows) and BL-120 (worker on Droplet B).
- Acceptance that said "on staging" is re-scoped to the local rig, as in the 2026-11-16 re-plan (`local-rig` label): BL-103, BL-113, BL-121, BL-050, BL-065. Repeat it on a server once one exists.

## Consequences

- A reviewer or evaluator sees the product through a laptop run, not a public URL. Phones reach the API only over the local network.
- Nothing in the rig tests TLS, nginx, the real domain, Droplet-to-Droplet networking or the production compose file. Those stay unverified until a server exists.
- The staging R2 bucket is real shared storage. The rig must clean up what it creates, and its tokens are kept in local, untracked env files.

## Revisit when

The owner names a provider and a purchase date. Then write a new note that supersedes this one and unblock the `blocked-server-domain` cards.
