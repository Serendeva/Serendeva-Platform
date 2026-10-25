# Mobile completion D: plan outfits, activity, wardrobe depth, insights, measure from photos

Planning only (no code). Written 2026-10-24 in worktree `Serendeva-mobile-w2`, branch `feature/SEV-0-mobile-plan-event` off `develop`. Rules that apply to every batch: `CLAUDE.md` (no `any`, no `!`, `ReactElement` returns, tokens and kit only, `readonly` props, `handle*` handlers, `is/has/can/should` booleans, explicit return types), `AGENTS/DESIGN_SYSTEM.md` §0 and the §11 checklist, `AGENTS/MOBILE_ARCHITECTURE.md` §3.1 (simple features are flat `screens/ components/ hooks/ api/ utils/`; `calendar`, `outfits`, `try-on`, `body-scan` use `presentation/ domain/ data/`; keep each folder's own layout and file-name case: PascalCase components/screens/datasources, camelCase hooks/utils, `*.api.ts` in flat features). Copy follows `DESIGN_SYSTEM.md` §8: calm, specific, no exclamation marks, no codes shown.

## 0. How the batches stack

| # | Branch (stacked on the previous) | Est. changed lines | New dependency |
|---|---|---|---|
| 1 | `feature/SEV-0-mobile-plan-event` (off `develop`, this branch) | ~1,650 | none |
| 2 | `feature/SEV-0-mobile-activity` | ~1,500 | none |
| 3a | `feature/SEV-0-mobile-wardrobe-edit` | ~850 | none |
| 3b | `feature/SEV-0-mobile-wardrobe-find` | ~1,250 | none |
| 4 | `feature/SEV-0-mobile-insights` | ~1,050 | none |
| 5 | `feature/SEV-0-mobile-body-detect` (do not start until the backend branch `feature/SEV-0-body-metrics-detect` is merged to `develop`. **Base rule:** branch off `develop` only once the backend branch **and batch 2** (`useJob`, `GET /jobs`, `jobs` query keys) are both merged; otherwise stack on the newest unmerged batch and rebase onto `develop` after the backend merge) | ~1,500 | none |

Batch 3 was asked for as one PR ("wardrobe-depth"). Edit + search + sort + filters + kit `BottomSheet`/`SearchField` + fake-backend filtering + tests is about 2,100 lines, over the 2,000 ceiling, so it is split at 3a/3b (3b is independent of 3a except for shared files). Estimates are rough: re-count with `git diff --stat develop...HEAD` (excluding lockfiles) before marking a PR ready; if a batch passes ~1,800, move its last item (named per batch below) to a follow-up branch.

Hot files that every batch touches, which is why the branches are stacked, not parallel: `apps/mobile/__tests__/helpers/backend.ts` (1,066 lines already: **add new routes in new helper modules** `helpers/backend-schedule.ts`, `backend-jobs.ts`, `backend-analysis.ts`, each exporting a function the main `route()` delegates to, so the diff stays small and merge conflicts stay mechanical), `packages/api-client/src/keys.ts`, `core/navigation/RootNavigator.tsx`, `PROGRESS.md`, `design-system/index.ts`.

**Every batch, before "ready for review"** (CLAUDE.md quality gates): rebuild changed workspace packages (`@serendeva/api-client` has `main: dist/`, so after any `keys.ts` edit run `pnpm --filter @serendeva/api-client build` before mobile typecheck/Jest, or you get stale keys), then `pnpm --filter @serendeva/mobile typecheck && pnpm --filter @serendeva/mobile lint && pnpm --filter @serendeva/mobile test && pnpm --filter @serendeva/mobile bundle:check`; `PROGRESS.md` (tick boxes, dated Changelog line with "Not verified", placeholder ledger); `AGENTS/DESIGN_SYSTEM.md` §13.2 rows for new screens; `graphify update .`; open the PR as **draft** until local checks pass (CI minutes). Show light and dark screenshots in the PR (manual; say "Not verified" for anything not seen on a device). Each batch lists mutation checks: break the named line, see the named test fail, restore.

## 1. Facts from the repo that shape the plan

- **Calendar today.** `CalendarScreen` shows `Choosing an outfit for an event is coming soon.` and `EventCard` calls `usePlannedOutfits(event.id)` per event (`GET /calendar/events/:id/outfits`, one request per card) and does `planned.data?.find(row => row.date === day)`. `CalendarEvent` (domain) drops `timezone`; `PlannedOutfit` has no `outfitId`. `queryKeys.calendar.plannedOutfits(eventId)` exists. Day keys are device-local (`dayKey`, `groupByDay`).
- **Schedule slots** (`API_REFERENCE.md` Schedule; `API_DESIGN.md` ~l.610): a slot is the day (general) or **one event**, holding **one** outfit. An event has **one entry, on one date**, whichever of its days. So today's `row.date === day` is wrong for multi-day events (day 2 shows "No outfit planned yet", planning there is `409 SCHEDULE_SLOT_TAKEN`). `date` must be one of the event's days **read in the event's own timezone (UTC when null)**; `200` = same outfit already in that slot and date; `409 SCHEDULE_SLOT_TAKEN` = different outfit, or same outfit on another day of that event; `409 SCHEDULE_LIMIT_EXCEEDED` = 400 entries dated today (UTC) or later; `400 SCHEDULE_DATE_OUTSIDE_EVENT`; `404 OUTFIT_NOT_FOUND` / `CALENDAR_EVENT_NOT_FOUND` / `SCHEDULE_NOT_FOUND`; throttle 30/min on POST and DELETE; `GET /schedule?from&to` both required, inclusive, at most 92 days, paginated (`pageSize` max 100). No PATCH: **change = DELETE then POST**. Deleting an outfit or an event removes its entries (server-side cascade).
- **Jobs:** `GET /jobs` (newest first; `status` active|QUEUED|PROCESSING|COMPLETED|FAILED, one value; `type`; `page`; `pageSize`) and `GET /jobs/:jobId`. **There is no retry endpoint**; terminal rows are immutable. Only `garment:process`, `avatar:generate`, `avatar:render-try-on`, `outfit:recommend` (and `body:measure` once the backend branch lands) create `ProcessingJob` rows (checked: `processingJob.create` in wardrobe, avatar, try-on, recommendation services), so the list is not full of platform noise: **show every type, with fallback copy, no client-side type filtering** (filtering would make short pages). `GET /jobs` is not used anywhere in the app today (only `GET /jobs/:id` in try-on). Rows are pruned nightly (`jobs-prune`), so history is recent, not forever.
- **Daily suggestions retry:** only a `COMPLETED` run is cached (`recommendation.service.ts` `todaysRun`), so after a `FAILED` run the plain `GET /outfits/suggestions/daily` starts a new run (counts toward the 20/day quota); `refresh=true` is not needed.
- **Realtime:** `events.ts` `CHECKS` requires `entityId` to be a **string** for `job:completed`/`job:failed`, while the shared `wsJobCompletedSchema` allows `null` (`ProcessingJob.entityId` is nullable). A null would be silently dropped. Batch 2 fixes the validator and types (`string | null`).
- **Garment worker overwrites user edits:** `garment-result.handler.ts` on completion sets `category: trusted ? classification.category : null` and the same for `style`, discarding whatever the user set (including the optional category/style chosen in `AddClothingScreen` at upload). `name` is not touched. So editing category/style is only meaningful once the garment is `READY`. (Backend finding for the owner; see open decisions.)
- **`GarmentResponse` has no `season`, `fabric`, `createdAt`.** `PATCH` accepts `season[]` but the app cannot read it back, so an edit form cannot prefill it and sending `season: []` could wipe it. `updateGarmentSchema = createGarmentSchema.partial()`: `name` is 1-120 chars and **cannot be cleared to null**, `category`/`style` **cannot be cleared**. PATCH is strict-ish partial: send only changed fields.
- **Kit gaps** (`design-system/index.ts`): no `BottomSheet`/`Dialog`, `IconButton`, `Toast`, `Switch`, `SegmentedControl`, `SearchField`, `Stat`, `ErrorState`. Existing screens use pushed stack screens for forms/pickers (`EventForm`, `StylePreferences`), `Alert.alert` for confirmations, and `EmptyState` (with a retry action) as the error state. `JobStatus` renders a live region plus a moving bar per row. Tokens: `spacing` is `xs 4 / sm 8 / md 16 / lg 24 / xl 32 / xxl 48` (no 12; the wardrobe grid builds 12 from `sm + xs`), `radii.xl` 28 for sheets, `colours.overlay` exists, `MIN_TOUCH_TARGET` 44, `compactHitSlop` (vertical only; the parent must leave room).
- **Tests:** Jest + RNTL against `fakeBackend` (`__tests__/helpers/backend.ts`), real `<App />` via `renderSignedInApp`, socket helpers (`serverEmits`, `acceptConnection`), `backend.hold/fail/requests`. The fake PATCH merges any body with no validation, `GET /wardrobe/garments` filters only `category` and `isFavorite`, there is no `/schedule`, no `GET /jobs` list, no `/wardrobe/analysis`.
- **Tab screens stay mounted** (bottom tabs), so state held in a tab screen survives tab switches, not an app restart. `DESIGN_SYSTEM.md` §6 says search/filter state persists in navigation params on mobile; for a tab screen that is local state. Noted as a deliberate deviation in 3b.

---

## Batch 1: `plan-event` — plan an outfit for an event from the Calendar

### User stories
1. As a person with an event, I choose one of my saved outfits for it from the Calendar and see it on the event card.
2. I can change the outfit or take it off, and the card says so straight away.
3. If I have no saved outfits, I am told how to make one and can go there in one tap.
4. For an event that spans days I choose which day the outfit is for, and I still see it when I look at the other days.
5. (Optional, see open decision 2) I can plan the day's own outfit with no event.

### UX flow and states
- **Calendar tab.** Each `EventCard`'s outfit area has three states: *loading* (skeleton, as now), *none* ("No outfit planned yet" + `secondary` sm button **Plan outfit**), *planned* (preview thumbnail, name, `Badge` "Planned", caption when needed, ghost sm **Change** and **Remove**). The "coming soon" note and its Calendar line are deleted. Per-card buttons are `secondary`/`ghost`, not black, because a black button on every card breaks "one primary per screen" (§2.2); this deviates from §13.2's "black Plan outfit" and §13.2 is edited to say why.
- **Plan outfit screen** (new pushed route `PlanOutfit`, like `EventForm`): `ScreenHeader` "Plan outfit" with the event title as subtitle, back control. Body: for an event that covers more than one day, a "Which day?" row of `Chip`s (one per event day, max 35, horizontal scroll, default = the selected calendar day if it is one of the event's days, else the event's first day); then the list of saved outfits (infinite scroll, same paging as `SavedOutfits`), each a compact selectable row: up to three piece thumbnails on `surfaceMuted`, name (fallback "Suggested look"), occasion label, and a `Badge` "Matches this event" when the outfit's occasion equals the event's. Selected row: 2 px `primary` border plus a check icon (never colour alone) and `accessibilityState={{ selected: true }}`. Sticky footer: the screen's one primary button **Plan outfit** (**Change outfit** when replacing). Pressing it with nothing chosen shows "Choose an outfit first." under the list (the button is not disabled, §6). In replace mode the current outfit is preselected and tagged `Badge` "Planned now".
- **Empty (no saved outfits):** `EmptyState` "No saved outfits yet" / "Build a look on the Avatar tab, or keep one of today’s suggestions, and it will be here." action **Build a look**, which does `navigation.navigate('Main', { screen: 'TryOn' })` (the "Build a look" section lives on the Avatar tab; there is no separate screen).
- **Loading:** skeleton rows with the final row height, label "Loading your outfits". **Error:** `EmptyState` "Couldn’t load your outfits" + message + **Try again**. **Offline:** the same error with the network wording from `describeApiError`; a mutation that fails offline leaves the selection and shows the message under the list (offline mutation queue is a stub, so nothing is queued silently).
- **Light + dark:** only `makeStyles`/tokens; selected border uses `colours.primary`, the check icon `colours.onPrimary` on a `primary` disc.
- **A11y:** row label `"<name>, <occasion>, <n> pieces"`; `Plan outfit for <event title>` / `Change outfit for <event title>` / `Remove outfit from <event title>` on the card buttons; the planned block keeps `Planned outfit: <name>` (existing tests rely on it). Hit targets: rows `minHeight 44`; `sm` buttons use `compactHitSlop`, the two ghost buttons sit side by side with `spacing.sm` between them and no vertical overlap; the card has `padding md` so the slop stays inside the parent on Android.
- **Copy:** "Plan outfit", "Change", "Remove", "Planned", "Matches this event", "For Saturday 8 November" (caption). Remove needs **no confirm dialog**: it is cheap and reversible and the outfit is kept (§2.4); the card updates at once.

### Data and API behaviour
- Window: `GET /schedule` for `from = dayKey(today - 1)`, `to = dayKey(today + DAYS_SHOWN)` (37 days, inside the 92 cap; the extra day on each side catches entries whose zone date is one day off the device date). Fetch **all pages** (`pageSize` 100; loop until `page >= totalPages`, hard cap 5 pages = 500, enough for the 400-entry cap). One query replaces the N per-event queries.
- The entry for an event is the single row with `calendarEventId === event.id`. Show it on **every** device day the event appears on; show the caption "For <weekday day month>" (formatted from the row's `date` via `parseDayKey`, a calendar day, not an instant) when the event spans more than one zone day or the row date differs from that card's day.
- **Date sent to `POST /schedule`** is computed in the event's zone by a pure util `eventDaysInZone(event): readonly string[]` (new, `calendar/presentation/utils/eventDays.ts`): zone = `event.timeZone ?? 'UTC'`; day key via `Intl.DateTimeFormat('en-CA', { timeZone, year, month, day })`; days run from the zone day of `startsAt` through the zone day of `endsAt - 1 ms` (or just the start day when `endsAt` is null or not after the start), so an end exactly at midnight does not reach the next day (Google all-day events); step by adding a day to the `YYYY-MM-DD` key with UTC date arithmetic (never by adding 24 h to an instant, which breaks on DST), cap at 35 days; an unknown zone name (`RangeError`) falls back to UTC. `dateToPlan(event, selectedDayKey)` returns `selectedDayKey` if it is one of those days, else the first day. `CalendarEvent` gains `timeZone: string | null` mapped in `toEvent` from `response.timezone`.
- **Change = DELETE then POST** (in one mutation, order fixed): if the chosen outfit equals the current one and the date is unchanged, close the screen and send nothing. Otherwise `DELETE /schedule/:id` (a `404 SCHEDULE_NOT_FOUND` counts as success), then `POST /schedule` carrying the old entry's `notes`. If the POST fails after the DELETE succeeded: make **one** best-effort `POST` of the old outfit/date/notes to restore it; if that succeeds the message is "Couldn’t plan that outfit. Your previous outfit is still planned."; if it also fails the message is "Couldn’t plan that outfit, and the previous one was taken off. Try again." The cache is refetched either way, so the card shows the truth. Both outcomes are tested.
- **Double taps / races:** a `useRef` in-flight guard plus `isPending` (the `withdrawing` pattern in `ProfileScreen`); a second tap sends nothing. A retry that hits the same outfit/slot returns `200` and is treated as success. `409 SCHEDULE_SLOT_TAKEN` (another device planned something first): refetch the schedule, keep the screen open, show the message; the card now shows the other outfit and the button offers Change.
- **Stale data after mutation:** on success `setQueriesData` patches every cached schedule window (insert or remove the entry) for an instant update, then `invalidateQueries(queryKeys.calendar.all())`. Nest the schedule key under `calendar` so the existing `calendar.all()` invalidations (`useSaveEvent`, `useDeleteEvent`, Google sync/disconnect, which cascade-delete plans) refresh it for free. **Add** `queryKeys.calendar.all()` to `useDeleteOutfit`'s invalidations (deleting an outfit deletes its entries; today nothing refreshes the Calendar and the "Planned" badge goes stale).
- **Errors** (`describeCalendarError` gains these; everything else falls through to `describeApiError`):

| Response | Wording |
|---|---|
| `409 SCHEDULE_SLOT_TAKEN` | "Another outfit is already planned for this. Use Change to swap it." |
| `400 SCHEDULE_DATE_OUTSIDE_EVENT` | "That day isn’t part of this event any more. Pull to refresh your calendar and try again." (also invalidates events) |
| `409 SCHEDULE_LIMIT_EXCEEDED` | "You’ve planned as many outfits as we can keep. Remove one that’s coming up to plan another." |
| `404 SCHEDULE_NOT_FOUND` (remove) | no message: treated as already removed |
| `404 OUTFIT_NOT_FOUND` | "That outfit is no longer there." (also refetches the outfit list) |
| `404 CALENDAR_EVENT_NOT_FOUND` | existing "That event is no longer there." and the screen goes back |
| `429` | default "Too many attempts. Please wait a minute and try again." (30/min) |
| `401` | handled by the API client (refresh once, else sign-out); no per-screen wording |
| network / timeout | default "Can’t reach Séréndeva…" |

- **Known API gap to show honestly:** a Google sync that moves an event can leave its plan on a day outside the event (PROGRESS 2026-10-23). The card then shows the caption with the old date; Change fixes it (DELETE then POST with the new date).

### Files
Create:
- `apps/mobile/src/features/calendar/presentation/utils/eventDays.ts` (`eventDaysInZone`, `dateToPlan`)
- `.../presentation/screens/PlanOutfitScreen.tsx`
- `.../presentation/components/OutfitPickRow.tsx` (+ `OutfitPickRowSkeleton`), `.../components/PlannedOutfitBlock.tsx` (preview, name, badge, caption, Change/Remove; used by `EventCard`)
- `apps/mobile/__tests__/helpers/backend-schedule.ts` (fake `/schedule`)
- tests (below)

Modify:
- `domain/entities/CalendarEvent.ts`: `CalendarEvent.timeZone`; `PlannedOutfit` gains `outfitId`, `notes`, `calendarEventId`; new `PlanRequest { outfitId; date; calendarEventId; notes? }`.
- `domain/repositories/CalendarRepository.ts` + `data/repositories/CalendarRepositoryImpl.ts`: `listSchedule(range)`, `planOutfit(request)`, `removePlan(scheduleId)`; **remove** `listPlannedOutfits`.
- `data/datasources/CalendarRemoteDataSource.ts`: `schedule(range, signal)` (all pages), `createPlan(body)` (validate with the shared `createScheduleEntrySchema`, like `BodyMetricsRemoteDataSource.save`), `deletePlan(id)`; **remove** `plannedOutfits`.
- `presentation/hooks/useCalendar.ts`: `useSchedule(today)`, `usePlanOutfit()`, `useChangePlan()`, `useRemovePlan()`; remove `usePlannedOutfits`.
- `presentation/components/EventCard.tsx` (take `plan`, `planState`, `onPlan/onChange/onRemove`, `isRemoving`; fix the `day` prop comment), `presentation/screens/CalendarScreen.tsx` (one `useSchedule`, pass plans down, a single notice "Couldn’t load your planned outfits" + Try again when the schedule failed but events loaded, in which case cards hide the outfit area and Plan outfit rather than risk a 409; delete the "coming soon" note), `presentation/utils/errors.ts`.
- `packages/api-client/src/keys.ts`: replace `calendar.plannedOutfits(eventId)` with `calendar.schedule(range: { from; to })` = `['calendar', 'schedule', range]` (grep first that `apps/web` does not use `plannedOutfits`; if it does, keep it).
- `core/navigation/RootNavigator.tsx`: route `PlanOutfit: { date: string; calendarEventId?: string; replaceScheduleId?: string }` in `RootStackParamList` + `Stack.Screen`.
- `features/outfits/index.ts`: export `useSavedOutfits` (not exported today); `useOutfits.ts`: `useDeleteOutfit` also invalidates `queryKeys.calendar.all()`.
- `__tests__/helpers/backend.ts`: replace `state.plans` with `state.schedule: ScheduleEntry[]` (seed keeps `sch_1` for `evt_offsite`), serve **both** `GET /calendar/events/:id/outfits` (kept for contract) and `/schedule` from it so they agree; delegate `/schedule` routes to `backend-schedule.ts`; `DELETE /outfits/:id` and `DELETE /calendar/events/:id` also remove entries (the real cascade); seed gains a saved outfit set and one multi-day event and one event with `timezone: 'Asia/Colombo'`. `EVENT` seed objects gain `timezone`.
- Docs: `PROGRESS.md` (changelog, remove the "Calendar Plan outfit" ledger item, tick), `AGENTS/DESIGN_SYSTEM.md` §13.2 Calendar and Plan outfit rows.

### Fake backend (`backend-schedule.ts`) must behave like the API
`POST /schedule`: parse with `createScheduleEntrySchema` (strict, real-date check), 404 for an outfit not in `state.suggestions.outfits` and for an unknown event, `date` must be in the event's days (computed **independently** of the app's util: `toLocaleDateString('en-CA', { timeZone })` per day of `[start, end)`), same outfit + same slot + same date = `200` with the stored entry, other outfit or same outfit other date = `409 SCHEDULE_SLOT_TAKEN`, 400 entries dated today or later = `409 SCHEDULE_LIMIT_EXCEEDED`, else `201` with `scheduleId`. `GET /schedule`: require `from` and `to`, 400 over 92 days or `to < from`, sort by date then creation, paginate. `DELETE /schedule/:id`: 204 or `404 SCHEDULE_NOT_FOUND`. The existing `backend.fail/hold/requests` hooks cover errors and races (`backend.fail('POST /schedule', fail(409, 'SCHEDULE_SLOT_TAKEN'))`).

### Tests
Integration `__tests__/integration/calendar/plan-outfit.test.tsx` (the real App, Calendar tab):
- shows the seeded plan; one `GET /schedule` request for the window and **no** `GET /calendar/events/:id/outfits` request (kills the N+1);
- Plan outfit on an unplanned event: opens the picker, saved outfits listed, choose one, `POST /schedule` body `{ outfitId, date, calendarEventId }` (no `notes` key), card shows "Planned";
- Change: requests in order `DELETE` then `POST`; same outfit chosen = **zero** requests and the screen closes;
- Change where the POST fails after the DELETE: restore POST succeeds (message "…still planned") and restore POST also fails (message "…taken off"); card matches the fake's state either way;
- Remove: one `DELETE`, no `Alert`, card returns to "No outfit planned yet"; a `404 SCHEDULE_NOT_FOUND` also ends in that state with no error;
- double tap on Plan outfit sends one `POST`; second tap during `hold` does nothing;
- `200` (already planned, retry) is shown as success; `409 SCHEDULE_SLOT_TAKEN` race: message shown, schedule refetched, card now shows the other outfit;
- `400 SCHEDULE_DATE_OUTSIDE_EVENT` and `409 SCHEDULE_LIMIT_EXCEEDED` wording; `429` wording;
- multi-day event: the plan shows on day 2 with the "For …" caption; the "Which day?" chips send the chosen date;
- **timezone, independent of the machine’s zone** (do not set `process.env.TZ`: Jest sandboxes `process.env` per file, so it may never reach ICU, and if it does it can leak into other files on the same worker): seed two events at the **same instant**, one with `timezone: 'Pacific/Kiritimati'` (UTC+14) and one with `'Pacific/Pago_Pago'` (UTC-11). Their zone dates are 25 hours apart, so they always differ and the device’s date can match at most one of them, on any machine. Assert each `POST /schedule` `date` equals **its own zone’s** date, computed in the test with `Intl.DateTimeFormat('en-CA', { timeZone })` from the same instant (the app’s `eventDaysInZone` is not used in the assertion). Add a `timezone: null` event whose date must be the UTC day. The "send the device `dayKey`" mutation check therefore fails on any machine.
- empty (no saved outfits): empty state and **Build a look** navigates to the Avatar tab; picker error + retry; picker skeleton (`backend.hold('GET /outfits')`);
- deleting an outfit from Saved outfits then opening the Calendar no longer shows it as planned; deleting an event removes its plan from the fake and the list;
- Google (read-only) event can still be planned (no Edit button, Plan outfit present).
- Update `calendar.test.tsx` only where the text or request counts changed (the "coming soon" assertion, if any).

Unit: `eventDays.test.ts` (fixed ISO instants, device independent): Asia/Colombo, `America/Los_Angeles`, `Pacific/Kiritimati`, null to UTC, all-day ending exactly at midnight, multi-day, DST change day (Europe/London 2026-10-25 has 25 hours), unknown zone falls back, cap; `dateToPlan` selects the selected day or the first; schedule datasource unit test (all pages loop stops, cap of 5, body validated by the shared schema); `errors.test.ts` mapping.

Mutation checks (break, see red, restore): send `dayKey(device)` instead of `dateToPlan`; compare `row.date === day` again in `EventCard`; skip the DELETE before the POST in change; remove the in-flight guard; remove the `calendar.all()` invalidation from `useDeleteOutfit`.

### Edge cases covered
Event with no end; all-day Google event; event spanning days; event in another zone; zone name invalid; plan limit; outfit deleted while the picker is open (OUTFIT_NOT_FOUND, list refetched); event deleted elsewhere; two devices; Hermes `Intl` with `timeZone` (**Not verified on a device**, both platforms); signed `previewUrl` expires in an hour (the schedule query refetches on focus/refresh; `Image` failing to load falls back to the empty `surfaceMuted` block as the card does today).

---

## Batch 2: `activity` — what we're working on, from `GET /jobs`

### User stories
1. I can see photos, avatars, try-ons and outfit suggestions that are still being made, and how they ended.
2. When something failed I am told in plain words and offered the one action that can fix it, where one exists.
3. The list updates by itself when a job finishes.

### Entry points
A new **Activity** `SettingRow` first in Profile's settings card, with value `"2 in progress"` while jobs are active (from the same active query, polled only while there are active jobs), else no value. The banner tap behaviour is **not changed** (banner tests exist; `routeForAction` untouched). New route `Activity: undefined` (pushed over the tabs).

### Screen (`ActivityScreen`) and states
Header "Activity", subtitle "What we’re working on". Pull to refresh; refetch on screen focus.
- **In progress** section (only when active jobs exist): one `JobStatus` per active job (`queued` / `processing`). Title = type label ("Garment photo", "Your avatar", "Outfit on your avatar", "Today’s outfits", fallback "Background task"); message from the table below. A job older than 5 minutes shows "Taking longer than usual. You can keep using the app." (dev jobs sit `QUEUED` forever with no AI worker; this keeps the screen honest). Computed from `queuedAt` at render; the 5 s poll re-renders it.
- **Earlier** section: quiet rows (not `JobStatus`: it adds a live region and an animated bar per row, noisy for 20 rows): type label, one-line outcome, relative time ("Today 14:05", "Yesterday", "12 Oct"), a status icon **and** word ("Done"/"Didn’t work", icons `circle-check`/`circle-alert`, never colour alone). Whole row is a button when it has a destination (below); `Try again` is a separate ghost sm button when a retry exists.
- **Loading:** skeleton rows ("Loading your activity"). **Empty:** `EmptyState` "Nothing here yet" / "Photos you add and avatars you make show up here while we work on them." action **Add garment**. **Error (nothing loaded):** `EmptyState` + **Try again**. **Stale/offline (error but data kept):** a caption "Showing what we last saw. Pull to refresh." above the list. **Next-page failure:** footer button "Couldn’t load more — try again" (the wardrobe pattern).
- A11y: section titles `accessibilityRole="header"`; each row one label `"Garment photo, didn’t work, 2 hours ago. We couldn’t process this photo."`; retry button label `Try again: Garment photo`. Light/dark via `makeStyles`.

### Copy and mapping (local, `utils/activityCopy.ts`)
Titles reuse `JOB_NOTIFICATION_COPY[type].completed.title` / `.failed.title` where present (so banner/push/Activity agree) with a local fallback; **that table is not edited** (it drives API push behaviour via `pushOn` and `hasLiveBanner`).

| Type | queued | processing | completed | failed (generic) |
|---|---|---|---|---|
| `garment:process` | In line — usually under a minute. | Removing the background and reading the details… | Ready to see. | We couldn’t process this photo. Try a clearer, well-lit one. |
| `avatar:generate` | In line — this can take a few minutes. | Building your 3D avatar… | Your avatar is ready. | We couldn’t make your avatar. Try again with your whole body in frame, in good light. |
| `avatar:render-try-on` | In line — usually under a minute. | Putting the outfit on your avatar… | The outfit is on. | We couldn’t try that outfit on. |
| `outfit:recommend` | In line. | Choosing from your wardrobe… | Today’s outfits are ready. | We couldn’t choose today’s outfits. |
| other / unknown | In line. | Working on it… | Done. | Something went wrong. |

Failure detail is mapped **locally by `error.code`** (`WORKER_ERROR_CODES` + `WORKER_FAILED`, `TIMED_OUT`, `ENQUEUE_FAILED`, `ATTEMPT_ABORTED`, `UNKNOWN`); anything unmapped uses the row's generic failed sentence. The server `error.message` is **never shown** (consistent with `describeApiError`).

### Retry matrix (no retry endpoint: "Try again" re-enters the original flow)
Shown only on a `FAILED` row that finished within 24 h and has no newer non-failed job of the same type in the loaded data.

| Type | Row tap | "Try again" | Why |
|---|---|---|---|
| `garment:process` | `GarmentDetail { garmentId: entityId }` (shows the FAILED notice; a deleted garment shows "This item is gone") | `AddClothing` | the original photo is not kept on the phone |
| `avatar:generate` | `BodyScanResult` | `BodyScanIntro` | photos are transient and deleted |
| `avatar:render-try-on` | `Main > TryOn { outfitId: entityId }` | same destination (the Try on button re-requests; `POST /avatar/try-on` is idempotent-cached) | the Avatar tab owns the request |
| `outfit:recommend` | `Main > Outfits` | invalidate the daily-suggestions query, then open the Outfits tab (a plain `GET …/daily` starts a new run after a FAILED one; it counts toward the 20/day quota, so no auto-retry) | verified in `recommendation.service.ts` |
| `body:measure` | none | **none until batch 5**; row shows the explanation only | no UI to restart yet |
| unknown | none | none | explanation only |

### Files
Create (flat feature `features/activity/`): `api/jobs.api.ts` (`list(params, signal)`, `get(id, signal)` via `api.getPage`/`api.get`), `hooks/useJobs.ts` (`useActiveJobs`, `useJobHistory` infinite query, `useJob(jobId)` for batch 5; polling uses `pollInterval(5_000)` and stops when nothing is active), `components/ActivityRow.tsx`, `components/ActiveJobCard.tsx`, `components/ActivitySkeleton.tsx`, `screens/ActivityScreen.tsx`, `utils/activityCopy.ts`, `utils/retry.ts` (pure: `retryFor(job, allJobs, now)`), `utils/time.ts` (relative time, locale `en-GB` like `dates.ts`), `index.ts`. `__tests__/helpers/backend-jobs.ts`.

Modify: `packages/api-client/src/keys.ts` (`jobs: { all, active(), history(), detail(id) }`; rebuild); `core/infrastructure/realtime/events.ts` (`entityId: string | null` for completed and failed in both the interfaces and `CHECKS`; `NotificationAction.targetId: string | null`); `features/notifications/hooks/useRealtimeSync.ts` (invalidate `queryKeys.jobs.all()` on every `job:completed`/`job:failed` and on reconnect, in addition to today's invalidations); `core/navigation/RootNavigator.tsx` (route); `features/profile/screens/ProfileScreen.tsx` (the Activity entry is a `SettingRow`, not the new `ActivityRow`); `__tests__/helpers/backend.ts` (delegate `GET /jobs`, keep `GET /jobs/:jobId` working for `TRY_ON_JOB_ID` and the new seeds); `PROGRESS.md`, `DESIGN_SYSTEM.md` §13.2.

Fake backend: `state.jobs: JobResponse[]` (seed: one `PROCESSING` garment, one `FAILED` garment with `WORKER_FAILED`, one `COMPLETED` avatar, one `FAILED` try-on, one `COMPLETED` daily run, one `QUEUED` older than 5 minutes), newest first, honours `status` (including `active`), `type`, `page`, `pageSize`, rejects an unknown `status` with `400`; `GET /jobs/:id` reads from the same array.

### Tests
Integration `__tests__/integration/activity/activity.test.tsx`: Profile row shows "N in progress" and opens the screen; sections and copy per type; `JobStatus` for active, quiet rows for history; pagination loads page 2 (`pageSize` 20) and a failed next page keeps the list with a retry; empty, error + retry, stale caption; **live refresh**: with the screen open, `serverEmits('job:completed', …)` moves the garment from In progress to Earlier without a manual refresh (asserts the extra `GET /jobs`); reconnect refetches; **a `job:failed` with `entityId: null` is no longer dropped** (and a banner/refresh happens); retry matrix (each destination, and "no Try again" for body:measure, stale failures, and failures superseded by a newer success); "Taking longer than usual" after 5 min; error wording by code, unknown code uses the generic sentence, server message never rendered (seed a message with a unique string and assert it is absent); focus refetch.
Unit: `retry.test.ts`, `activityCopy.test.ts` (every `JOB_TYPES` value has an entry or falls back; every `WORKER_ERROR_CODES` code maps), `time.test.ts`, `events.test.ts` additions for null `entityId`.
Mutation checks: restore `entityId` string-only check (the null test fails); drop the `jobs` invalidation in `useRealtimeSync` (live-refresh test fails); render `error.message` (the absent-string test fails); remove the 24 h or newer-success guard (retry tests fail).

### Edge cases
Job whose entity was deleted (row tap lands on the existing "gone" screens); two refreshes racing; very long history (20/page); pruned rows; clock skew (`queuedAt` in the future clamps to 0 ms); `completedAt` null on a failed job; the active query and the history query both contain a job for one render (history excludes ids present in the active list).

---

## Batch 3a: `wardrobe-edit` — edit a garment

### User stories
As a person, I can fix a garment’s name, category and style after the AI guessed wrong, and the wardrobe reflects it at once.

### Flow and states
`GarmentDetailScreen` gets a `secondary` **Edit** button above the `danger` Delete (§13.2), shown **only when `status === 'READY'`** (the worker overwrites category/style when a job completes, and a FAILED item has nothing to edit; the unedited states already explain themselves). New pushed route `EditGarment: { garmentId: string }`.
- `EditGarmentScreen`: back, "Edit item"; `Input` Name (max 120); Category chips (single choice, the eight categories; no "none": the API cannot clear it); Style chips (optional, can be **changed but not cleared**; tapping the selected one does nothing, and a one-line note under the group says "A style can be changed, not removed."); single primary **Save changes**. Season is **not offered** (not readable from the API: see open decision 3). No favourite control here (the heart on the detail screen already does a `PATCH {isFavorite}`).
- **Validation:** name trimmed; if the saved name exists and the field is emptied: "A name can’t be removed, only changed."; unchanged form + Save = back with no request; send **only changed fields** (`garmentChanges(draft, saved)`, the `changesFrom` pattern in `profileForm.ts`); never send an empty `name`, never `season`.
- **States:** loading skeleton (the detail query is shared: `useGarment`), load error `EmptyState`, `404 GARMENT_NOT_FOUND` → "This item is no longer in your wardrobe." with a button back; saving shows `loading` on the button; failure shows `describeWardrobeError` under the form with the form kept. Offline: the network message, form kept.
- A11y: chips `Category: Tops` style labels via `accessibilityState.selected`; error `accessibilityRole="alert"`. Copy: "Save changes", "Edit item", "Name", "Category", "Style (optional)".

### Files
Create: `features/wardrobe/screens/EditGarmentScreen.tsx`, `features/wardrobe/utils/garmentForm.ts` (draft type, `garmentChanges`, `nameProblem`), `__tests__/unit/features/wardrobe/garment-form.test.ts`, `__tests__/integration/wardrobe/edit-garment.test.tsx`.
Modify: `features/wardrobe/api/wardrobe.api.ts` (`update(id, changes)` for the three fields; `setFavorite` keeps working), `hooks/useWardrobe.ts` (`useUpdateGarment`: `onSuccess` `setQueryData` on `wardrobe.detail(id)` then `invalidateQueries(wardrobe.all())`, so list filters, category counts and later analysis refresh), `screens/GarmentDetailScreen.tsx` (Edit button), `features/wardrobe/index.ts` (export), `core/navigation/RootNavigator.tsx` (route), `__tests__/helpers/backend.ts` (**PATCH now validates** with `updateGarmentSchema` plus `.strict()`-equivalent: unknown keys 400, `name: ''` 400, `null` category 400, and `404`), docs.

### Tests
Integration: Edit hidden for PROCESSING/FAILED/UPLOADING; opens prefilled; changing only the name sends `{ name }` only; changing category + style sends both; unchanged = no request; clearing a saved name shows the message and sends nothing; wardrobe list and the "Tops" count update after saving a category change (list lives behind the detail screen: assert after back); `GARMENT_NOT_FOUND`; 400; network failure keeps the form; double tap = one PATCH. Unit: `garmentChanges` cases (trim, same-after-trim, case).
Mutation checks: send the whole draft instead of changes (only-name test fails); drop the invalidation (list test fails); allow Edit on PROCESSING (visibility test fails).

---

## Batch 3b: `wardrobe-find` — search, sort and filters on the Wardrobe

### User stories
I can find a garment by name, order the wardrobe (newest, most worn, not worn for a while, A to Z), and narrow by style or season on top of category and favourites.

### Kit additions (kit rule: add to the kit first, with states and a test)
- `design-system/components/SearchField.tsx`: Lucide `search` icon, text input, a clear (`x`) control (44 pt target, label "Clear search") that appears when there is text, `returnKeyType="search"`, `maxLength` prop, `accessibilityLabel` required. Export from `design-system/index.ts`. Test: renders, clears, a11y labels.
- `design-system/components/BottomSheet.tsx`: built on React Native `Modal` (`transparent`, `animationType="slide"`, `onRequestClose` = Android back), `colours.overlay` scrim that closes on tap, `radii.xl` top corners, `elevation2`, handle, title row with a Close control, safe-area bottom padding, `accessibilityViewIsModal`. **No new dependency** (a gesture/reanimated sheet library would need approval, and is not needed). Test with RN's Modal mock: not rendered when closed; renders children and title when open; scrim press and back call `onClose`.

### Flow and states
Wardrobe header area, top to bottom: `ScreenHeader` (subtitle `"N pieces"`, or `"N found"` when a search/filter is active, from `pagination.total` of page 1), `SearchField` ("Search your wardrobe", max 60), category `Chip` rail (counts hidden while a search or a style/season filter is active because they are totals), toolbar row: `Favourites` chip, **Sort** chip (label shows the current sort, e.g. "Newest"; opens the Sort sheet), **Filter** chip (shows a count when active; opens the Filter sheet), `ViewToggle`.
- **Sort sheet** (single choice, check icon on the current one): Newest added (`createdAt desc`, default), Oldest first (`createdAt asc`), Most worn (`wearCount desc`), Least worn (`wearCount asc`), Recently worn (`lastWornAt desc`), Not worn for longest (`lastWornAt asc`; never-worn come first by the API contract), Name A to Z (`name asc`), Name Z to A (`name desc`; unnamed items are always last). Picking closes the sheet. Label for `name` sorts notes nothing about case ("A to Z").
- **Filter sheet:** Style group (the eight styles, single choice, tap again clears) and Season group (Spring, Summer, Autumn, Winter, All season; single choice, tap again clears; note: "Season filters work on the season you set; it isn’t shown on items yet." — remove this line when the API returns `season`), buttons **Show results** (primary, closes) and ghost **Clear filters**. Colour filter is not offered (the API has none).
- **Search:** `useDebouncedValue(value, 300)` (new, `features/wardrobe/hooks/useDebouncedValue.ts`, no dependency; feature-local until a second user appears). The request uses the debounced, **trimmed** term and **omits the parameter when empty** (an empty `search` is a `400`); a term failing the shared `garmentSearchSchema` is not sent. List query uses `placeholderData: keepPreviousData` so typing never flashes the skeleton, and the in-flight request is cancelled by TanStack's `signal` when the key changes.
- **No-results states:** search active: `EmptyState` "No matches for “<term>”" / "Try another word, or clear the search." action **Clear search**; filters active: "Nothing matches these filters" / action **Clear filters**; favourites-only keeps today’s copy. In these states the sticky "Add garment" footer is hidden (EmptyState already has a primary action: one primary per screen, the existing `showAddFooter` rule is extended).
- **Loading/error/offline:** unchanged skeleton/`EmptyState` retry; a failed refetch with search active keeps the previous results (placeholder data) and the caption under the header "Couldn’t refresh. Showing earlier results." Persistence: local state (tab stays mounted); `DESIGN_SYSTEM.md` §6 says navigation params; this is called out in the PR as a deviation (a tab has no params to set).
- A11y: sort/filter chips `accessibilityRole="button"` with labels "Sort: Newest" and "Filter: 2 active"; sheet rows `accessibilityRole="radio"`/`selected`; list gets `accessibilityState={{ busy: true }}` while a search refetch runs.

### Files
Create: `design-system/components/SearchField.tsx`, `BottomSheet.tsx`, `features/wardrobe/hooks/useDebouncedValue.ts`, `components/SortSheet.tsx`, `components/FilterSheet.tsx`, `utils/sort.ts` (`SORT_OPTIONS`, labels, defaults), `utils/filters.ts` (`activeFilterCount`, `toListQuery`), tests.
Modify: `features/wardrobe/types.ts` (`GarmentFilter` gains `search?`, `style?`, `season?`, `sort?`, `order?`), `api/wardrobe.api.ts` (`list` sends them, omits empties), `hooks/useWardrobe.ts` (normalised query key object in `queryKeys.wardrobe.list(...)`, `placeholderData`), `screens/WardrobeScreen.tsx` (+~120 lines), `components/CategoryFilter.tsx` (counts optional already), `design-system/index.ts`, `__tests__/helpers/backend.ts` (the garment list now filters `style`, `season` (add `season` to the fake garment seeds), `search` (case-insensitive contains, `%`/`_` literal, 400 on empty/over 60/repeated), and sorts with the API’s tie-break on `id`, never-worn first on `lastWornAt asc`, unnamed last on `name`), docs.

### Tests
Integration: typing sends one request after the debounce (not per keystroke; use fake timers for the debounce only, or `waitFor` with real timers and assert request count); trimmed term; cleared box removes the param; whitespace-only sends nothing; 60-char limit; search combined with category and favourites in one request; no-results states and their actions; footer hidden there; sort sheet: each option sends the right `sort`/`order`, persists across a category change, closes on pick; filter sheet: style + season sent, count on the chip, Clear filters; placeholder data keeps rows visible while refetching (no skeleton flash); subtitle shows "N found"; counts hidden while searching; error with search keeps earlier results. Unit: `toListQuery`, `activeFilterCount`, `useDebouncedValue` (fake timers), `SearchField`, `BottomSheet`, wardrobe-api query params.
Mutation checks: send `search=''` (the omit test fails); remove debounce (request-count test fails); drop `keepPreviousData` (no-flash test fails); drop the `id` tie-break in the fake and the paging test about stable pages shows it matters.

### Edge cases
Debounced term applied after the screen unmounts (no state update warning); sort that the API rejects (`400`) cannot be produced because options are a closed union from `GARMENT_SORT_KEYS`; very long names; items without a name when sorting by name; pagination after changing the sort resets to page 1 (new key); pull to refresh keeps filters.

---

## Batch 4: `insights` — closet insights from `GET /wardrobe/analysis`

### User stories
I can see how my wardrobe is used: how much I own, what I wear, what I have forgotten, and my mix of categories and styles.

### Entry and screen
Wardrobe `ScreenHeader` gets an `action` (the Calendar’s Plus pattern: `Pressable`, `MIN_TOUCH_TARGET`, `accessibilityLabel="Wardrobe insights"`, Lucide `chart-column` icon, per-icon import). New pushed route `WardrobeInsights: undefined`. Screen (`InsightsScreen`, title "Insights", subtitle "How you use your wardrobe"):
1. **Summary** — three kit-style stat tiles in one row: Pieces (`totalCount`), Favourites (`favoriteCount`), Worn in 30 days (`wornLast30Days` of `readyCount`). Needs a kit `Stat` (§5.1: caption `label` + `metric` value); add `design-system/components/Stat.tsx` with a test first, not Profile’s private `StatsRow`.
2. **Not worn lately** — `unwornForDays30` and `neverWornCount` as two plain lines ("4 pieces not worn in 30 days", "2 never worn"), then a horizontal shelf of `forgotten` garments (up to 10, `GarmentImage` thumbnails + name), each a button to `GarmentDetail`. Section hidden when both lists are empty.
3. **Most worn** — shelf of `mostWorn` (up to 5) with "Worn N times" under each.
4. **By category** and **By style** — labelled bars drawn with Views (name, count, bar proportional to the largest, neutral `text` fill on `surfaceMuted`, direct labels per §3.1). Up to nine buckets (eight categories plus `UNCATEGORIZED`; eight styles plus `UNSTYLED`), more than the five-series limit for coloured charts, so this is a ranked list with numbers as text, which is also the screen-reader alternative; no chart dependency. `UNCATEGORIZED` is labelled "Not sorted yet", `UNSTYLED` "No style yet".
5. Footer note when `totalCount > readyCount`: "N pieces are still being prepared and aren’t counted yet."

**States:** loading skeleton with the final layout ("Loading your insights"); error `EmptyState` "Couldn’t load your insights" + **Try again** (429 maps to the default wait message: route is throttled 30/min, so **no polling**, only pull to refresh and refetch on focus when stale); empty closet (`totalCount === 0`): `EmptyState` "Nothing to show yet" / "Add a few pieces and we’ll show how you wear them." action **Add garment**; `readyCount === 0` but `totalCount > 0` (everything still processing or failed): its own copy "Your pieces are still being prepared" / "Insights appear once at least one is ready." (not the all-zeros screen); `readyCount > 0` but no wears yet: sections 2 and 3 show "Nothing worn yet. Mark an outfit as worn and it will appear here." Offline/stale: last data kept with the caption "Showing what we last saw." Light/dark via tokens. A11y: each bar row is one element `"Tops, 5 pieces"`; shelves are lists with item labels; tile `accessibilityLabel="Favourites, 3"`.

### Data
`wardrobeApi.analysis(signal)` returns `WardrobeAnalysisResponse` (the shared type; `types.ts` aliases `WardrobeAnalysis`). Hook `useWardrobeAnalysis()` with key `[...queryKeys.wardrobe.all(), 'analysis']` (add `queryKeys.wardrobe.analysis()`), so every existing `wardrobe.all()` invalidation (add/delete/edit/wear, realtime `garment:*` jobs) refreshes it for free; `staleTime` 60 s. `OutfitCard`’s wear already invalidates `wardrobe.all()`, so wearing an outfit updates the insights.

### Files
Create: `features/wardrobe/screens/InsightsScreen.tsx`, `components/insights/InsightStatRow.tsx`, `BarList.tsx`, `GarmentShelf.tsx`, `InsightsSkeleton.tsx`, `utils/insights.ts` (bar model: sort descending, label mapping, max, percent), `design-system/components/Stat.tsx`, `__tests__/helpers/backend-analysis.ts`, tests.
Modify: `api/wardrobe.api.ts`, `hooks/useWardrobe.ts`, `types.ts`, `index.ts`, `screens/WardrobeScreen.tsx` (header action), `core/navigation/RootNavigator.tsx`, `packages/api-client/src/keys.ts`, `design-system/index.ts`, `__tests__/helpers/backend.ts`, docs.

Fake backend: `GET /wardrobe/analysis` computed from `state.garments` with the API’s rules (READY only except `totalCount`; 30-day boundary inclusive; `forgotten` never-worn first; `UNCATEGORIZED`/`UNSTYLED`; top 5 / top 10), plus a `fail()`-able 429.

### Tests
Integration: entry from the Wardrobe header opens it; figures match the seed; shelves open `GarmentDetail`; bars ordered and labelled; all four special states; error + retry and 429 wording; no repeated requests while idle (no polling); adding a garment elsewhere then reopening refetches (shared invalidation); wearing an outfit then opening shows the new count. Unit: `insights.ts` model, `Stat`, `BarList` label text.
Mutation checks: use the wrong key namespace (the invalidation test fails); show the all-zeros screen for `readyCount === 0` with `totalCount > 0` (state test fails).

---

## Batch 5: `body-detect` — measure my body from two photos (**blocked on the backend branch; do not build yet**)

Contract (read-only, from the backend branch’s `docs/API_REFERENCE.md`, `POST /users/me/body-metrics/detect`): multipart `frontPhoto` + `sidePhoto` (both required, 10 MB, JPEG/PNG/WebP) + `referenceObject` `A4_PAPER | CREDIT_CARD` (no other fields), optional `Idempotency-Key`; `202 { jobId, status: 'QUEUED', estimatedSeconds: 20 }`; throttle 5/min; needs body-data consent **and a verified email**; one scan at a time. Result via `job:completed`/`job:failed` or `GET /jobs/:id`; `COMPLETED` result is `{ bodyMetricsId, confidence }` only; the numbers come from `GET /users/me/body-metrics` (`source: 'photo'`, `confidence`). The server saves automatically (no confirm step); a later `PUT` flips `source` back to `manual`. Failed codes: `LOW_CONFIDENCE`, `INVALID_MEASUREMENTS`, `INVALID_RESULT`, `CONSENT_REVOKED`, `ATTEMPT_ABORTED`, `TIMED_OUT`, `LANDMARKS_NOT_FOUND`, `REFERENCE_OBJECT_NOT_FOUND`. `DETECT_REFERENCE_OBJECTS`, `detectBodyMetricsSchema`, `BodyMetricsDetectResponse` exist only in that unmerged branch’s `packages/types/src/body-metrics.ts`: **import them from `@serendeva/types` after the merge; do not copy them locally.** Depends on batch 2 (`useJob`, `GET /jobs`) and on the shared `JobStatus` pattern.

### Flow
Entry points: a `secondary` **Measure from photos** button on the measurements screen (`MeasurementsEditor`, both the Profile route and the avatar route) and a third option on `BodyScanIntroScreen` ("Measure my body from photos", under "Use my measurements instead"). A **separate route** `MeasureFromPhotos` (not a mode flag on `BodyScanCamera`: `ConsentResumeTarget` is a closed union of screen names and the consent screen `replace`s by name with no params; the `AvatarMeasurements` precedent) and `MeasureResult`. `ConsentResumeTarget` gains `'MeasureFromPhotos'`; the mutation uses `meta: { consentResume: 'MeasureFromPhotos' }`.
1. **Gate.** Consent: `BodyScanIntro` pattern (anything but a known `true` goes to `BodyDataConsent { resume: 'MeasureFromPhotos' }`). Email: if `user.isVerified` is false, show a block "Confirm your email first" / "We use it to protect your account before scanning." with **Resend email** (`useResendVerification` from the auth feature index) instead of the form; the API’s `403 EMAIL_NOT_VERIFIED` has the same wording (stale local state).
2. **Capture.** Tips (stand straight, whole body, fitted clothes, plain background, hold the sheet or card flat against your body in both photos: **copy to be confirmed with the AI worker owner**), a required "What are you holding for scale?" pair of `Chip`s (A4 paper, Credit card; no default, the worker needs the right one), two photo slots Front and Side, both required (side is optional for the avatar, required here), `PrivacyNote` ("Deleted from your phone as soon as they’re sent. Our servers delete them when the scan ends."). Primary **Measure** is never disabled; pressing with something missing lists exactly what is missing.
   - Refactor first (own commit): extract the slot UI and the "held photos are discarded on unmount" logic from `BodyScanCameraScreen` into `components/PhotoSlot.tsx` and `hooks/useBodyPhotos.ts`; both screens use them; the existing avatar tests must pass unchanged.
3. **Submit.** `useDetectBodyMetrics` → `POST` with a **new `Idempotency-Key` per submit** (photos are discarded after every attempt, so a retake is a different request; reusing a key would give `409 IDEMPOTENCY_CONFLICT`); upload timeout 90 s as for the avatar; local photos discarded in a `finally` (the `CreateAvatarUseCase` pattern); the `Measure` button is guarded against double taps.
4. **Track.** On `202`, the screen shows a `JobStatus` card bound to `useJob(jobId)`: queued "In line — usually under a minute.", processing "Measuring from your photos…". Never blocks: **Keep browsing** (ghost) pops to the start of the stack; completion arrives on the screen if still open, else via the banner. Polling uses `pollInterval` and **stops after 3 minutes** with "Taking longer than usual. You can keep using the app. We’ll tell you when it’s ready." (there is no AI worker yet, so in dev the job stays `QUEUED`; the screen must say so and not spin forever). Opening `MeasureFromPhotos` while a `body:measure` job is active (`GET /jobs?type=body:measure&status=active&pageSize=1`) goes straight to tracking it.
5. **Result** (`MeasureResultScreen`, reached by `replace` on completion and from a tapped banner): reads `GET /users/me/body-metrics` (invalidate the measurements key first), shows the measured values with the existing `MeasurementsSummary`, a confidence word (thresholds are an open decision) and "These are estimates from your photos. Check them and correct anything that looks off." Buttons: primary **Looks right** (pop to top), secondary **Edit measurements** (to `BodyMeasurements`; saving there flips the source to manual), ghost **Measure again**, ghost **Make my avatar from these** (`AvatarMeasurements`). No numbers in logs, analytics, banners or pushes.
6. **Failure** (job `FAILED` or submit error), `DESIGN_SYSTEM.md` §7.1 `failed` state in place with retry:

| Code / response | Wording |
|---|---|
| `LOW_CONFIDENCE` | "We couldn’t get a clear reading. Retake the photos in good light, standing straight with your whole body in frame." |
| `LANDMARKS_NOT_FOUND` | "We couldn’t find your whole body in the photos. Step back so your head and feet are in frame." |
| `REFERENCE_OBJECT_NOT_FOUND` | "We couldn’t see the sheet or card you chose. Hold it flat and in view in both photos." |
| `INVALID_MEASUREMENTS` / `INVALID_RESULT` | "The numbers didn’t look right, so we didn’t save them. Try again, or enter them yourself." |
| `CONSENT_REVOKED` | "You turned off body data, so the scan stopped." + button to the consent screen |
| `ATTEMPT_ABORTED` | "The scan was cancelled." |
| `TIMED_OUT` | "The scan took too long. Try again." |
| `403 CONSENT_REQUIRED` | existing avatar wording; consent screen, resume `MeasureFromPhotos` (photos are gone and must be retaken, same accepted limit as the other screens) |
| `403 EMAIL_NOT_VERIFIED` | "Confirm your email first." + resend |
| `400 VALIDATION_ERROR` | "Add both photos and choose what you held for scale." |
| `400 FILE_INVALID_TYPE` / `413` | existing photo wording |
| `409 JOB_ALREADY_ACTIVE` | reconcile: track the running scan; "A scan is already running. We’ll show it here." |
| `409 IDEMPOTENCY_*` | "That request is still being sent. Wait a few seconds and try again." |
| network / timeout (lost `202`) | reconcile first with `GET /jobs?type=body:measure&status=active`; if one exists track it, else "Couldn’t send your photos. Check your connection and take them again." |
| `429` | default wait message |

Buttons on failure: primary **Retake photos**, ghost **Enter measurements** (to `BodyMeasurements`). Server `error.message` is never shown; mapping is local.

### Files
Create: `features/body-scan/presentation/screens/MeasureFromPhotosScreen.tsx`, `MeasureResultScreen.tsx`, `components/PhotoSlot.tsx`, `ReferenceObjectPicker.tsx`, `MeasureProgress.tsx`, `hooks/useBodyPhotos.ts`, `hooks/useDetectBodyMetrics.ts`, `utils/measureErrors.ts`, `utils/confidence.ts`, `domain/usecases/DetectBodyMetricsUseCase.ts` (discard-in-finally), repository/datasource `detect(photos, referenceObject, key)` additions in `BodyMetricsRepositoryImpl`/`BodyMetricsRemoteDataSource` (multipart, field names exactly `frontPhoto`, `sidePhoto`, `referenceObject`).
Modify: `BodyScanCameraScreen.tsx` (use the extracted pieces), `BodyScanIntroScreen.tsx`, `MeasurementsEditor.tsx` (button; watch its 381 lines), `core/navigation/consent.ts`, `RootNavigator.tsx` (two routes), `packages/api-client/src/keys.ts` (**`bodyMetrics.me()`**: the measurements key is a private const in `useBodyMetrics.ts` today and realtime cannot invalidate it; move it into `queryKeys` and use it everywhere), `useRealtimeSync.ts` (`body:measure` completion/failure invalidates it and the jobs keys), `features/activity/utils/retry.ts` (`body:measure` failed row gets **Try again** to `MeasureFromPhotos`), fake backend, docs.
**Cross-package item (needs an owner decision):** a banner/push for a finished scan needs a `body:measure` entry in `JOB_NOTIFICATION_COPY` (`packages/types/src/notification-copy.ts`; the backend branch has none) plus a `routeForAction` case (`entity: 'body-metrics'` to `MeasureResult`). That table drives API pushes (`pushOn`), so the change belongs with the API owner. Without it the screen still works (tracking on screen, Activity row), only the banner is missing; `onJobEnded` already skips unknown types.

### Fake-backend simulation (no worker exists)
`backend-measure.ts`: `state.measure = { mode: 'stays-queued' | 'completes' | 'fails', failCode?, confidence }`. `POST /users/me/body-metrics/detect`: 403 `CONSENT_REQUIRED` when `bodyDataConsent` is false; 403 `EMAIL_NOT_VERIFIED` when the new `state.account.isVerified` is false (`profile()` currently hardcodes `true`); 400 unless both files and a valid `referenceObject` are present and **no other form field** is (assert on `TestFormData.parts`); 409 `JOB_ALREADY_ACTIVE` while a scan is active; records the `Idempotency-Key`; returns `202 { jobId: 'job_measure_1', status: 'QUEUED', estimatedSeconds: 20 }`. `GET /jobs/job_measure_1` and `GET /jobs?type=body:measure` read `state.measure.job`; tests move it with a helper `finishMeasure(backend)` and then `serverEmits('job:completed', …)` to mirror the real push. On completion the fake replaces the eight measured fields, **leaves `weight`, `footLength`, `footWidth` untouched**, sets `source: 'photo'` and `confidence`, and a later `PUT` sets `source: 'manual'`, matching the contract. `stays-queued` is the default, mirroring dev.

### Tests
Integration: gate (consent, unverified email) before any camera; both photos and an object required (no request otherwise, reasons listed); multipart field names and no extra fields; photos discarded (assert the discard mock for each file after success, after a 4xx and after a network error); new key per submit; tracking states and the 3-minute stop copy (pure `pollDelay…` helper unit-tested in the style of `polling.test.ts`); completion via socket and via polling shows the result with the new numbers and the confidence word; every failure code above; `409 JOB_ALREADY_ACTIVE` and lost-`202` reconcile track the running job; relaunch resumes tracking; result "Edit measurements" saves and source becomes manual; avatar flow tests unchanged after the `PhotoSlot` refactor. Unit: `measureErrors`, `confidence`, `DetectBodyMetricsUseCase` discards in `finally`.
Mutation checks: skip the discard on error; reuse one key across submits; ignore the unverified-email gate.

### Not verifiable until the worker exists
A real scan, real confidence values, the real failure codes’ wording against actual worker output, a device camera/permission flow, and the `estimatedSeconds` figure.

---

## 2. Gaps audit (mechanical: every `### \`METHOD /path\`` in `docs/API_REFERENCE.md` searched for in `apps/mobile/src`; manually corrected where the search was naive)

No mobile UI today (and where this plan covers it):
- `GET /schedule`, `POST /schedule`, `DELETE /schedule/:id`: batch 1. `GET /calendar/events/:id/outfits` has a client but is replaced by the schedule window in batch 1 (route stays valid).
- `GET /jobs` (list): batch 2 (only `GET /jobs/:id` is used today, by try-on).
- `GET /wardrobe/analysis`: batch 4. `GET /wardrobe/garments` params `search`, `sort`, `order`, `style`, `season`: batch 3b. `PATCH /wardrobe/garments/:id` fields `name`, `category`, `style`: batch 3a (`season`: blocked on the API, see below).
- `POST /users/me/body-metrics/detect`: batch 5.
- **Not planned here, left as gaps for the owner:**
  - `POST` / `GET /users/me/data-export` ("Download my data"): no screen. A Profile row with a status card and a download link is small (poll `GET` while `PENDING`; signed URL valid 1 h; `409 EXPORT_ALREADY_RUNNING`, `429`).
  - `GET /outfits/suggestions/daily?refresh=true`: unused on purpose (costs quota); the Outfits tab’s "Check again" re-reads only.
  - `POST /outfits/:id/wear` body `rating` (1-5) and `notes`: the app sends no body, so the data the recommender could use is never collected.
  - Google-owned calendar events: the API lets `occasion`, `dressCode`, `isIndoor`, `latitude`, `longitude` change, but `EventFormScreen` refuses every Google event outright ("This event comes from Google"); and the form never asks `description`, `isIndoor` or coordinates for own events.
  - `POST /wardrobe/garments` fields `season` and `isFavorite`: `AddClothingScreen` sends only name, category, style (and see the worker-overwrite finding above).
  - `GET /wardrobe/stats` `mostWorn` (up to 10): unused (batch 4 uses `analysis.mostWorn`).
  - `GET /wardrobe/garments/:id/3d`: a stub on the API (always unavailable), no UI needed.
  - Plan an outfit for the **day** (`calendarEventId` null): only if open decision 2 says yes.
- Designed buttons or values not wired:
  - Calendar "Plan outfit" (batch 1; also remove its placeholder-ledger line).
  - Garment detail "Edit" (design §13.2; batch 3a). Fabric, Added, Season on the detail screen are placeholders: `GarmentResponse` lacks `fabric` (the worker already stores it), `createdAt` and `season`. These are backend asks; the ledger must be empty at the RC (2026-12-11).
  - Profile stat row in §13.2 lists "garments, outfits, wears"; the app ships Garments, Outfits, Avatar. "Wears" needs a total from the API (e.g. add to `GET /wardrobe/stats`) or the spec line is edited.
  - Weather line on "Today’s outfit": placeholder (no weather API).
  - Today’s planned outfit is not used by the Avatar tab’s "Today’s outfit" (nice follow-up once batch 1 lands: prefer today’s scheduled outfit over the AI’s best match).
- Out of scope per the brief: Google Sign-In, AR, Sentry, deep links.

## 3. Open decisions for the owner (not settleable from the repo)

1. **Plannable outfits:** saved outfits only (this plan), or also unsaved AI suggestions (the API accepts any of your outfits)? Saved only avoids scheduling something that later disappears from the Outfits tab.
2. **Day-level plan** (no event): include "Outfit for this day" on the Calendar (about +250 lines, would push batch 1 to ~1,900) or leave for a follow-up?
3. **Season / fabric / createdAt on garments:** the API must return them (and say what `PATCH season[]` does to an unspecified season) before an edit form can show or edit season, and before the detail placeholders can go. Until then season is not editable and the filter note stays.
4. **Worker overwrite of category/style:** should `garment-result.handler.ts` keep a user-set category/style instead of replacing it with the classification (or null)? It makes the optional upload fields and the new Edit unreliable while an item is processing; this plan gates Edit on `READY` as a workaround, which is the interim, not the fix.
5. **Activity visibility:** show every job type with fallback copy (this plan), or hide some (e.g. completed daily runs, which the user never asked for)?
6. **`body:measure` banner/push copy:** add an entry to the shared `JOB_NOTIFICATION_COPY` (and `pushOn` policy, plus a route target) in the backend branch, or ship batch 5 without a banner?
7. **Confidence display:** words ("High / Medium / Low") with thresholds (proposal: >= 0.8, >= 0.65, else "Low: check them") or a percentage? The API only stores results >= 0.5.
8. **Reference-object instructions and default:** the exact tip copy for holding an A4 sheet or credit card, and whether to default the picker (this plan: no default).
9. **BottomSheet in the kit** (batch 3b, built on `Modal`, no dependency) versus pushed screens for sort and filter. Either needs no dependency; a gesture-driven sheet library would.
10. **Remove-plan confirmation:** none (this plan, §2.4 "undo over confirm") versus the app’s usual `Alert` confirm for deletes. A Toast with Undo needs a new kit component.
11. **Batch 3 split** into 3a/3b (this plan) or one PR with the `large-pr-approved` label.
12. **Per-card button weight:** `secondary` "Plan outfit" on every event card (this plan, one-primary rule) versus the §13.2 black button.

## 4. Verification (what can and cannot be claimed)

Runnable locally per batch: typecheck, lint, Jest (integration against the fake backend + unit), `bundle:check`. **Not verifiable here:** a real device or Expo Go run, Hermes `Intl` time zones, the Android back button on `BottomSheet`, VoiceOver/TalkBack, large text, dark-mode screenshots, the real API (the fake mirrors the documented contract, so a drift is invisible until an integration run), and anything involving the AI worker (batch 5). Each PR body and `PROGRESS.md` entry lists those as "Not verified".
