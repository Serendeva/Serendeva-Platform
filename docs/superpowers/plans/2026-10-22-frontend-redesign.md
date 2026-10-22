# Frontend redesign — rollout plan

> **Gate:** no code until Dimath approves the logo, palette and this plan (review page published 2026-10-22). Radix UI, lucide and font packages are pre-approved. Mobile follows the system light/dark setting.

Spec: [`../specs/2026-10-22-frontend-redesign-design.md`](../specs/2026-10-22-frontend-redesign-design.md) · Rules: [`AGENTS/DESIGN_SYSTEM.md`](../../../AGENTS/DESIGN_SYSTEM.md)

Each phase = one PR (≤ 2000 changed lines), branch `feature/SEV-<n>-<summary>` off `develop`. Tick in `PROGRESS.md` only when verified. Owners are suggestions (web: Dilma, mobile: Malan, tokens/CI: Dimath).

## Phase 0 — Approval
- [x] Palette (brass accent) and type (Cormorant + Inter) approved 2026-10-22; logo mark A (hanger) chosen
- [ ] Trademark search done for mark A (swap to A2 or B if it fails) (WIPO / NIPO / USPTO) before the mark ships in stores; then finalise the chosen mark as outlined SVG in `packages/ui/src/brand/` (mark, wordmark, lockup, app icon, favicon, monochrome)

## Phase 1 — Tokens + guardrails (`packages/ui`) — unblocks everything
- [ ] `packages/ui/src/tokens/{colour,typography,space,radius,elevation,motion,z,chart}.ts` with light + dark values from `DESIGN_SYSTEM.md` §3
- [ ] Build script emits `dist/tokens.css` (`:root` + `[data-theme='dark']`) and typed exports; `package.json` `exports` for `@serendeva/ui/tokens` and `@serendeva/ui/tokens.css`
- [ ] `scripts/check-contrast.ts` (WCAG ratio for every text/bg, accent/bg, borderStrong/surface pair) wired into `pnpm test` of the package; fails below the floors in §3.1
- [ ] Unit tests: token shape complete for both themes, no missing keys, contrast script mutation-checked
- [ ] Web Stylelint config (no raw colours / `!important` outside `tokens.css`); mobile ESLint `no-restricted-syntax` for colour literals in `src/features/**`
- [ ] Update `TECH_STACK.md` (§3.1 Styling: tokens in `@serendeva/ui`, Tamagui not adopted), `FOLDER_STRUCTURE.md` (`packages/ui` description)
- **Verify:** `pnpm --filter=@serendeva/ui test lint typecheck build`

## Phase 2 — Mobile foundation (`apps/mobile/src/design-system`)
- [ ] Load Cormorant + Inter (`expo-font`) in boot splash; fall back to system on failure
- [ ] `ThemeProvider` / `useTheme()` (follows system live, optional persisted override); `navigationTheme` derived from theme
- [ ] Re-point existing tokens/components to `@serendeva/ui` (keep component prop names; deprecate `colours` export with re-map so features keep compiling); fix `error`/`success` colours
- [ ] Build missing kit components in priority order: `Skeleton`, `JobStatus`, `ErrorState`, `Toast`, `BottomSheet`, `SegmentedControl`, `Switch`, `PrivacyNote`, `GarmentCard`
- [ ] Dev-only design gallery screen
- **Verify:** `pnpm test --filter=@serendeva/mobile`, typecheck, lint; bundle on Android; screenshot light + dark

## Phase 3 — Web foundation (`apps/web`)
- [ ] Import `tokens.css` in `globals.css`; delete ad-hoc variables/hex literals; `next/font` for Cormorant + Inter; no-flash theme script + cookie
- [ ] Add approved deps (Radix primitives, lucide-react, TanStack Table, Recharts if not present)
- [ ] Kit in `src/components/ui/`: `Button` (real variants), `Input`/`FormField`, `Card`, `Badge`, `Chip`, `Skeleton`, `EmptyState`, `ErrorState`, `Toast`, `Dialog`, `Menu`, `Tabs`, `Table`, `Stat`, `JobStatus`, `PrivacyNote`
- [ ] `/design` gallery route (dev only; excluded from prod build)
- [ ] `error-messages.ts` mapping API error codes → friendly copy
- **Verify:** `pnpm test --filter=@serendeva/web`, build, axe on gallery

## Phase 4 — Restyle existing surfaces (in place, no new features)
- [ ] Web: shell (sidebar/topbar), auth pages, dashboard overview, catalog list/detail → kit + tokens [web owner]
- [ ] Web: landing (editorial pass, new type, spacing, keep content/images) [web owner]
- [ ] Mobile: Auth, Wardrobe (grid, filters, add, detail), Outfits, Profile, Calendar → kit + states (loading/empty/error) [mobile owner]
- [ ] Consent screen + `PrivacyNote` wiring (also unblocks the known 403 `CONSENT_REQUIRED` gap in `PROGRESS.md`)
- **Verify:** per-screen DoD (`DESIGN_SYSTEM.md` §11); Playwright smoke for web flows; Lighthouse a11y ≥ 95 on portal + landing

## Phase 5 — Feature-bound patterns (land with their features)
- [ ] `JobStatus` wired to WS `job:completed` / `job:failed` + `GET /jobs` reconcile in wardrobe add, avatar create, try-on
- [ ] Avatar reveal + try-on stage (§7.2), non-3D fallback
- [ ] Portal analytics: `Stat`, charts themed from tokens, suppressed-bucket state (§5.3), table/text alternatives
- [ ] API-key one-time reveal pattern, account-deletion flow (§7.6)

## Phase 6 — Hardening
- [ ] Playwright + axe in CI for web; mobile accessibility spot-check checklist run (VoiceOver/TalkBack)
- [ ] Reduced-motion and 200 % font-scale pass on both platforms
- [ ] PR template gets the DoD checklist; `CLAUDE.md`/`AGENTS.md` rule verified in an agent dry-run (ask an agent to add a screen; confirm it uses tokens/kit)

## Cut lines (if time runs short, drop in this order)
1. Landing editorial pass (keep tokens/fonts swap only)
2. Mobile gallery screen, `SegmentedControl`, `Switch` extras
3. Web dark theme polish (tokens exist; skip per-screen visual QA)
Never cut: tokens, contrast CI, state coverage (loading/empty/error), consent screen, a11y basics.
