# Mobile Atelier restyle, PR 2: Add garment, Garment detail, body-data consent

Branch `feature/SEV-0-mobile-atelier-add-detail-consent` off PR 1 (`feature/SEV-0-mobile-atelier-auth-tabs-wardrobe`); PR targets `develop` after PR 1 merges. Part of `2026-10-22-frontend-redesign.md` Phases 2, 4 and 5 and closes the PROGRESS 2.5 item "Body-data consent screen" (`POST /avatar` answers `403 CONSENT_REQUIRED` today because nothing in the app grants consent; see the SEV-26 changelog line).

Visual reference: Figma `Atelier / Mobile / Light` frames Add garment, Garment detail and Body data consent (file `uWQX19w9q4AVLjTjzhHEHs`, page Séréndeva v2, read by eye). Rules: `AGENTS/DESIGN_SYSTEM.md` §5.1, §5.2, §7.1, §7.3, §7.7, §8, §9, §11, §13.2. Code rules: `AGENTS/CODE_STANDARDS.md`, `AGENTS/MOBILE_ARCHITECTURE.md` (body-scan is a Complex feature: presentation / domain / data; `core/` never imports `features/`). Tokens only in `features/`; light theme only; match the surrounding comment density and PascalCase component files.

## Facts found in the code (they shape this plan)

1. `core/api/client.ts` has `get/getPage/post/patch/delete` but no `put`, although the method union has `'PUT'`.
2. The app has no source for consent: `PublicUser` in the auth store has no `bodyDataConsent`, `useProfile` is a stub and `profileApi.getProfile` is untyped. `GET /users/me` returns `UserProfileResponse.bodyDataConsent` (`packages/types/src/user.ts`). Logout calls `queryClient.clear()`, so consent never leaks across accounts. The query persister is a stub and navigation state is not persisted.
3. `CreateAvatarUseCase` deletes the local body photos in `finally`, and `BodyScanCameraScreen` clears its photos on error. So after a `403` the photos are gone by design (DATA_LIFECYCLE §1). **"Resume" means returning to the step that needed consent (the camera, to retake), never replaying the upload.** Keeping body photos alive across a consent prompt would break the transient rule.
4. `BodyScanIntro` is the only route into `BodyScanCamera` (TryOn, Profile and Result all go through Intro), so Intro's "Start" is the single proactive gate.
5. Kit gaps: `Button` has only `primary`/`secondary` (need `ghost` and ghost `danger`); no `PrivacyNote`, `Eyebrow`, `JobStatus`, back-capable header. `Button` `loading` already blocks presses.
6. `GarmentResponse` has **no fabric, season or createdAt**, so Figma's "Fabric", "Added" and the "Summer" season badge have no source. "Edit details" has `PATCH /wardrobe/garments/:id` in the API but no mobile UI.
7. Garment status has no queued signal (`POST` answers `PROCESSING` straight away), and the create response has no `jobId`. The global `NotificationBanner` already announces garment `job:completed`/`job:failed`, and `useRealtimeSync` re-reads `wardrobe.all` (which includes detail keys) after every reconnect.

## Scope

In: kit `Button` `ghost` + `danger`, `ScreenHeader` back variant, `Eyebrow`, `PrivacyNote`, `JobStatus` row; `api.put`; body-data consent screen wired end to end (gate + central `403` routing); minimal Profile "Body data & consent" withdraw row (Task B2); Add garment restyle. Out: **Garment detail restyle (Task D) moves to PR 3** (decided up front because the withdraw row and the placeholders push this PR to the cap), `Toast` kit (see Task C), ThemeProvider/dark, `Skeleton`/`GarmentCard` kit, edit-details, Body-scan intro/camera/result restyle (PR 3), Idempotency-Key on uploads (needs a headers option in the client; risk below).

Owner decisions (2026-10-22, do not reopen): (1) Garment detail shows **placeholders** for Fabric, Added and Season, per §7.7: they belong to PR 3 with Task D, are logged in the PROGRESS placeholder ledger when that PR lands, and must be wired or removed by the RC. (2) PR 2 **adds a Profile withdraw row** so the consent screen's "withdraw any time in Profile" is true.

Decisions taken here: "Edit details" not rendered (no dead buttons). Favourite toggle and "Last worn" stay (removing them removes behaviour); heart becomes Lucide `Heart`. Name/category/style fields stay on Add garment (PR 1 keep-behaviour precedent), shown below the capture card once a photo is chosen. `AddClothing` drops `presentation: 'modal'` (Figma shows a back chevron, not a sheet).

## Task A: kit and client (presentational, no business logic)

1. `design-system/components/Button.tsx`: variants `ghost` (text only, `text` colour) and `danger` (ghost with `error` text; §5.1 "ghost danger"). Test: `__tests__/unit/design-system/button.test.tsx` (variants, loading blocks press).
2. `ScreenHeader.tsx`: optional `onBack` renders a 44 pt Lucide `ChevronLeft` (`accessibilityLabel="Back"`) on its own row and switches the title to `typography.h2` (title2 for stack screens per §13.2). Test: `screen-header.test.tsx`.
3. New `Eyebrow.tsx` (`label` type in `accentText`), `PrivacyNote.tsx` (Lucide `Lock` + one line on `surfaceMuted`, `md` radius, text grouped for screen readers), `JobStatus.tsx`: props `state: 'queued' | 'processing' | 'completed' | 'failed'`, `title`, `message`, `thumbnail?: ReactNode`, `action?: { label; onPress }`; 2 px indeterminate bar (`text` on `surfaceMuted`) for queued/processing only, static when `useReducedMotion()` (reanimated 4 is installed); `accessibilityLiveRegion="polite"`, row label "<title>, <message>". Export all from `design-system/index.ts`. Tests: `eyebrow.test.tsx`, `privacy-note.test.tsx`, `job-status.test.tsx` (each state, bar hidden when completed/failed, reduced motion, action press).
4. `core/api/client.ts`: `put<T>(path, body, options)`. Test: case in `__tests__/unit/core/api-client.test.ts`.

## Task B: body-data consent (wired)

Files (body-scan, Complex): `domain/entities/BodyDataConsent.ts`, `domain/repositories/ConsentRepository.ts`, `domain/usecases/GrantBodyDataConsentUseCase.ts`, `data/datasources/ConsentRemoteDataSource.ts` (`GET /users/me` typed `UserProfileResponse` -> `bodyDataConsent`; `PUT /users/me/consents/body-data` `{ granted: true }` validated with `setBodyDataConsentSchema`), `data/repositories/ConsentRepositoryImpl.ts`, `presentation/hooks/useBodyDataConsent.ts` (`useBodyDataConsent` query on `queryKeys.auth.me()` so the Profile PR shares the cache; `useGrantBodyDataConsent` mutation whose hook-level `onSuccess` patches that cache to `true`), `presentation/components/ConsentPoint.tsx` (40 px `surfaceMuted` disc + Lucide icon, `heading` + `bodySmall`), `presentation/screens/BodyDataConsentScreen.tsx`, `index.ts` export. Copy lives in the screen's copy constants, verbatim from Figma.

Navigation: `RootStackParamList.BodyDataConsent: { resume: ConsentResumeTarget }`, `ConsentResumeTarget = 'BodyScanCamera'` (closed union in `core/navigation`, serializable, no callbacks). Registered with `headerShown: false`; no deep link.

Flow:
- **Gate.** Intro "Start": consent `true` -> `navigate('BodyScanCamera')`; `false`, unknown or errored -> `navigate('BodyDataConsent', { resume: 'BodyScanCamera' })` (granting is idempotent, so asking again is harmless); query pending -> Start shows `loading`.
- **Allow and continue.** Ref guard + `isPending` guard + `loading` (one `PUT` per tap burst). Per-call `onSuccess` -> `navigation.replace(resume)`: stack becomes Intro -> Camera, so back from Camera lands on Intro. Per-call callbacks do not fire after unmount (TanStack v5), so backing out mid-request never navigates; the cache is still patched by the hook-level `onSuccess`.
- **Failure of the `PUT`.** Stay, inline `alert` text from `describeApiError` (network, timeout, 429, 5xx wording), button re-enabled, no navigation, no retry loop.
- **Not now / system back / iOS swipe.** `goBack()`, no request.
- **Central `403 CONSENT_REQUIRED`.** `core/infrastructure/cache/queryClient.ts` gets a `MutationCache` `onError`: if `isApiError(err, 'CONSENT_REQUIRED')` and `mutation.meta.consentResume` is set, invalidate `queryKeys.auth.me()` and, only when `navigationRef` is ready and the current route equals `consentResume` (the person is still there) and is not already `BodyDataConsent`, `navigationRef.dispatch(StackActions.replace('BodyDataConsent', { resume }))`. Replace (not push) keeps one Camera in the stack after Allow. `meta` typed via TanStack's `Register` augmentation in `core`. Opt-in only: `useCreateAvatar` sets `meta: { consentResume: 'BodyScanCamera' }`; `PUT /users/me/body-metrics` will reuse it later. Camera screen hides its inline error for `CONSENT_REQUIRED`; `avatarErrors.ts` gets a fallback message ("Allow the use of your body data to make an avatar, then take your photos again.") in case the route guard did not fire.
- **App killed mid-flow.** Cold start opens Main; the server is the truth (`GET /users/me`); nothing consent-related is stored on the device.
- **Revoked later** (other device, or the Profile row once built): the cached `true` is at most 30 s stale; the `403` path above corrects it and invalidates the cache.

Layout: `Screen` edges top+bottom; `ScrollView` with `Eyebrow`, `title1` (`h1`), paragraph, three `ConsentPoint`s, `PrivacyNote`, caption last; sticky footer (`backgroundTranslucent`) with black "Allow and continue" and ghost "Not now". At `fontScale >= 1.5` the footer moves into the scroll content so the text stays reachable.

Tests: `__tests__/integration/avatar/consent.test.tsx` (new), `__tests__/unit/features/body-scan/consent-data.test.ts` (datasource parse, `PUT` body), `__tests__/unit/core/consent-routing.test.ts` (MutationCache rules).

## Task B2: Profile withdraw row (minimal; the full Profile restyle is PR 4)

`ProfileScreen.tsx` gains one row, "Body data & consent", reading the same `useBodyDataConsent` query (state text "Allowed" / "Not allowed", "Checking…" while pending, no state shown on error). When allowed, pressing it opens a confirm `Alert` ("Withdraw consent?", message: existing measurements are kept, you can't make a new avatar until you allow it again, your avatar stays viewable and deletable; buttons "Cancel" / "Withdraw"); "Withdraw" calls `PUT /users/me/consents/body-data` `{ granted: false }` via `useWithdrawBodyDataConsent` (same cache patch to `false`; `loading`/pressed guard, one request per tap burst; failure keeps the state and shows the mapped message). When not allowed, pressing it opens `BodyDataConsent` with `resume: 'Profile'` (extend the `ConsentResumeTarget` union; replace to Profile on success, no camera). Reuses kit pieces only; no new visual language. Tests in `profile`/consent integration tests: row shows state, withdraw confirm cancels without a request, withdraw sends `{ granted: false }` and flips the row, failure leaves it unchanged, then `POST /avatar` returns 403 and routes to consent.

## Task C: Add garment

- `AddClothingScreen.tsx`: `headerShown: false`, `ScreenHeader` "Add garment" with `onBack`. Capture `Card` with dashed `borderStrong` border (feature style on the kit `Card` `style` prop): Lucide `Camera` in a `surfaceMuted` disc, `heading` "Lay it flat on a plain surface", tip in `bodySmall`; with a photo, the preview (4:5, `surfaceMuted`) replaces the disc. Buttons full size (`md`, 44 pt): before a photo, primary "Take photo" + secondary "Choose from gallery"; after, secondary "Retake" / "Choose another", the details (name, category, style, unchanged rules) and the one primary "Add garment" (§5.2, was "Add to wardrobe"). "Open Settings" becomes `md`. This removes AddClothing's `sm` call sites from the PR 1 hitSlop follow-up.
- On success the screen **stays** (Figma "Adding now"): form resets, `AccessibilityInfo.announceForAccessibility`, and the new id joins a screen-local list. New `features/wardrobe/components/AddingNow.tsx`: `label` heading "Adding now" + one `JobStatus` per id via `useQueries` on `queryKeys.wardrobe.detail(id)` (seeded with `setQueryData` from the `POST` response in `useAddGarment`; polls through `pollWhileProcessing`; reconnect reconcile already covered by `useRealtimeSync`, so `GET /jobs` is not needed). Mapping: `UPLOADING` -> queued "In line, usually under a minute."; `PROCESSING` -> processing "Removing the background…" (no queued signal exists for garments; do not fake one); `READY` -> completed "Your <category> is ready." + "View" (opens `GarmentDetail`); `FAILED` -> failed "We couldn't process this photo. Try a clearer, well-lit one." + "View" (detail has Delete; there is no reprocess endpoint, the capture card above is the retry). Detail read failing -> the row keeps its last state (no error flash). Thumbnail: `GarmentImage` `thumbnail`.
- **Toast: not built.** §7.1 says toast only when the user has left the screen, and the global `NotificationBanner` already does that for garments; a screen toast would double-notify. The row's completed state is the on-screen signal. Kit `Toast` + banner migration stay Phase 5.
- Edge cases: camera/gallery permission denied (message + "Open Settings", existing); picker cancelled (form kept); photo too small/invalid (existing `PhotoError`, before upload); upload failure/timeout/`JOB_QUEUE_LIMIT`/`GARMENT_LIMIT_EXCEEDED` (inline alert, photo and details kept); double tap (existing `isPending` guard); leaving while rows process (never blocked; Wardrobe shows the status badge).

## Task D: Garment detail (MOVED TO PR 3; kept here as its spec)

Placeholders per owner decision 1: `features/wardrobe/placeholders.ts` exports typed constants for Fabric, Added and Season, each with `// placeholder: no API field (GarmentResponse has no fabric/season/createdAt)`; rendered where the Figma shows them, never persisted or sent; added to the PROGRESS placeholder ledger in that PR. Where the real field later exists (`createdAt` is the likeliest), the real value wins.

`GarmentDetailScreen.tsx`: `headerShown: false`, `ScreenHeader` "Garment" with `onBack` (the loading, gone and error states keep a back control). Image 4:5 on `surfaceMuted`, `lg` radius, `GarmentImage` error state on load failure. Name `h2` + Lucide `Heart` toggle (44 pt). `Badge`s: category, style, status when not ready. Attribute `Card`: Colour (swatch + value, or "Not detected yet"), Worn, Last worn. No Fabric/Added/Season (fact 6), no "Edit details". Ghost `danger` "Delete garment"; confirm `Alert` names the item ("Delete Navy knit tee?", buttons "Cancel" / "Delete"); in-flight delete shows `loading`; failure stays on screen with the alert text (existing). Status notice copy unchanged.

## Edge cases checked at 320 pt and 200 % font

Header back row and titles wrap, never truncate the name; badges wrap; attribute rows stack label over value when they do not fit (`flexWrap`); consent footer rule above; `JobStatus` text wraps beside a fixed 48 pt thumbnail. Verified in tests only through `fontScale` props where possible; real check needs a device.

## Tests

Change: `helpers/backend.ts` (state `bodyDataConsent`, default `true` so existing tests stay green; `GET /users/me`, `PUT /users/me/consents/body-data`, `POST /avatar` -> `403 CONSENT_REQUIRED` when `false`, like the API); `avatar.test.tsx` (first creation test starts with consent `false` and walks Allow); `wardrobe.test.tsx` (button "Add garment", stays on screen with an "Adding now" row, then the row turns ready/failed after `finishProcessing`; detail title "Garment", "Delete garment" + confirm copy); `button.test.tsx`, `screen-header.test.tsx`, `api-client.test.ts`.
New (consent): already granted skips the screen; Not now sends no request and returns to Intro; `PUT` failure keeps you there with the message; double tap sends one `PUT`; Allow -> Camera, back -> Intro; `403` on upload -> consent -> Allow -> Camera (one Camera in the stack); `403` after the person left Camera does not navigate; revoked (`403`) invalidates the cached consent.
Mutation-check candidates: remove the `isPending`/ref guard; drop the `meta` opt-in check; navigate on `PUT` failure; Not now sends a request; push instead of replace; drop the `fontScale` footer rule; map `PROCESSING` to queued copy.

## Verification (each task, from the worktree root)

`pnpm --filter @serendeva/mobile typecheck && pnpm --filter @serendeva/mobile lint && pnpm --filter @serendeva/mobile test`. Baseline: PR 1 head, 26 suites / 250 tests green. Cannot be verified here: device rendering, VoiceOver/TalkBack, real camera/gallery permission prompts, Android system back and iOS swipe-back, reduced-motion bar, real `403` against the API. Say so in the PR.

## Risks and unknowns

- Diff size: Task D already moved out. Estimate for A + B + B2 + C is ~1500-1800 lines with tests. **Cut line:** if over 1850 after Task C, move "Adding now"/`JobStatus` to PR 3 and keep `goBack()` on success.
- Uploads send no `Idempotency-Key`; a timed-out upload that the server accepted plus a retry makes a duplicate garment (pre-existing).
- `MutationCache` navigation from `core` is new; route-name check is the only guard against routing a person who already left. Unit-tested, not device-tested.
- "Your <category> is ready." needs a lower-case category noun; uncategorised falls back to "item".
- Duplicate notice: banner (global) and row both show completion while on Add garment; accepted until Phase 5.

## Definition of Done

`DESIGN_SYSTEM.md` §11 for the three screens (light only), PROGRESS 2.5 consent item ticked only after tests prove the flow, 2.6b Phase 2/4/5 notes + dated Changelog line, placeholder ledger unchanged (or updated per owner answer 1), PR ≤ 2000 changed lines, explicit `git add` paths, Conventional Commits with the Co-Authored-By trailer, independent Opus review before merge, `graphify update .`.
