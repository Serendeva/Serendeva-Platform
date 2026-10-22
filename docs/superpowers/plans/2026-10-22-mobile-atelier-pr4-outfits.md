# Mobile Atelier restyle, PR 4: Outfits tab wired to the daily suggestions

Branch `feature/SEV-0-mobile-atelier-outfits` off `develop`. Part of `2026-10-22-frontend-redesign.md` Phase 4. Visual reference: Figma `Atelier / Mobile / Light` frame "Outfits". Rules: `AGENTS/DESIGN_SYSTEM.md` §5.1 (`OutfitCard`, `Chip`, `JobStatus`, `Skeleton`), §7.1, §7.7, §8, §9, §13.2; `MOBILE_ARCHITECTURE.md` (outfits is a Complex feature: presentation / domain / data; features never import each other).

## Why this is more than a restyle
The Outfits tab is a placeholder ("Outfit ideas are on the way") and the feature's domain/data files are empty stubs, although the API has had `GET /outfits/suggestions/daily` and `POST /outfits/:id/save` since PR #33/#35. This PR wires them, so the screen in Figma is real.

## API facts (docs/API_REFERENCE.md, CONTRACTS_AND_EVENTS.md)
- `GET /outfits/suggestions/daily`: `200 OutfitResponse[]` (best match first, may be empty, final for the UTC day) or `202 { jobId }` (a run started or in flight). Limits: 20 runs/day, then `429 RATE_LIMIT_EXCEEDED`; throttle 20/min. `?refresh=true` costs quota: not used.
- `matchScore` is 0 to 100 (contract example 92.5) and nullable: shown as a rounded percent, hidden when null (§7.7).
- Pieces come as `items[].garment` (nullable for vendor items) with signed thumbnail URLs.
- `POST /outfits/:id/save` returns the outfit; idempotent.
- Realtime: `outfit:suggested` and `job:completed` for `outfit:recommend`: refresh the daily query.

## Design
- **Domain:** `Outfit` (id, name, occasion, matchScore, isSaved, reasoning, pieces[]), `DailySuggestions = { status: 'ready'; outfits } | { status: 'generating'; jobId }`, `OutfitRepository { getDailySuggestions(signal?); saveOutfit(id) }`. The old `OutfitCombination`, `ScoreOutfitUseCase`, `OutfitLocalDataSource` and `useOutfitSuggestions` stubs are removed (nothing else imports them).
- **Data:** `OutfitRemoteDataSource` (shape check: an array is ready, `{ jobId }` is generating, anything else is a failure) and `OutfitRepositoryImpl` mapping `OutfitResponse` to `Outfit`.
- **Presentation:** `useDailyOutfits` (TanStack query; polls while generating, slower when the live connection is up, **stops after 3 minutes** so a missing AI worker does not poll forever), `useSaveOutfit` (patches the cached list), `OutfitCard`, `OutfitCardSkeleton`, `OutfitsScreen`.
- **Screen:** header "Outfits" + "Suggested for today"; occasion `Chip` rail built from the occasions present (All first; hidden with fewer than two); `OutfitCard` list: up to three piece thumbnails on `surfaceMuted`, name (fallback "Suggested look"), occasion label, match percent in Playfair with "Fit match", reasoning when the API sends it, secondary "Save outfit" (becomes a disabled "Saved"). Pull to refresh re-reads (does not spend quota).
- **States:** loading (card skeletons, label "Loading outfits"); generating (`JobStatus` "Choosing from your wardrobe. This can take a minute." with "Check again", which stays available after polling stops); ready-and-empty ("No suggestions yet", add pieces, action to Add garment); error (retry); quota (`429`: plain message, no retry button); stale data kept when a refresh fails.

## Edge cases
Empty wardrobe; every item filtered out by a chip (cannot happen: chips come from the data); outfit with only vendor items (no garment: muted block); two taps on Save (guarded, one request); save fails (message under the card, state unchanged); suggestion arrives while the screen is closed (cache refreshed by the realtime handler, so it shows at once); missed events after reconnect (existing reconnect refresh now covers outfits); `202` then `200` with an empty list; unknown occasion value (shown as given, humanised).

## Tests
Fake backend gains the daily route (ready, generating, empty, quota modes) and `POST /outfits/:id/save`. Integration: ready list with percent, chips filter, generating then ready after the realtime event, empty, error and retry, quota, save once. Unit: occasion labels, repository mapping. `tabs.test.tsx` loses the placeholder assertions it replaces and keeps the title check. Mutation candidates: score shown when null, polling never stops, save sends twice.

## Not in this PR
Tapping a card (try-on of an outfit) and the Avatar tab's "Today's outfit" restyle (PR 5), event/weather suggestions (API PR C), dark theme.

## Verification
`pnpm --filter @serendeva/mobile typecheck && lint && test`. Not verifiable here: a device, the real AI worker (not built), VoiceOver/TalkBack, large text.
