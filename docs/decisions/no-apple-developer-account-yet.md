# No Apple Developer Account Yet

**Status:** Accepted (2026-11-19)
**Date:** 2026-11-19
**Decider:** Dimath (owner of BL-045, #159)
**Context:** `apps/mobile` in `serendeva-platform`. BL-045 asked whether the project has an Apple Developer account, and whether it is paid or free signing, because that decides iPhone, push and TestFlight scope.

---

## Status

No Apple Developer account exists. Neither the paid Apple Developer Program nor free signing is set up.

## Consequences

Anything that needs an Apple account cannot be produced until one exists:

- iOS push notifications (APNs credentials).
- TestFlight builds and App Store submission.
- EAS iOS builds.
- BL-070, iPhone acceptance (it also needs a Mac).

These cards keep the `blocked-apple` label and are resumed, not closed. Nothing in this repository is changed by this decision; the app keeps running in Expo Go and in the Android and local-rig flows described in `docs/DEPLOYMENT.md` and `apps/mobile/README.md`. Whether Expo Go on an iPhone is enough for a demo is not decided here and has not been tried.

## Revisit when

An account exists. Then write a new note that supersedes this one: say which kind it is (paid or free), what iPhone and push scope that allows, and remove `blocked-apple` from the cards above.
