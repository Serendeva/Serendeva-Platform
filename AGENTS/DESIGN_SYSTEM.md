# Séréndeva — Design System & UI/UX Guidelines

> **Authoritative** for every pixel a user sees: mobile app, B2B web portal, public landing page. Read this **before** writing or changing any UI. If code and this doc disagree, this doc wins (fix the code) unless `PROGRESS.md` says the migration has not reached that screen yet.
>
> Rationale, rejected alternatives and open decisions: [`docs/superpowers/specs/2026-10-22-frontend-redesign-design.md`](../docs/superpowers/specs/2026-10-22-frontend-redesign-design.md). Rollout: [`docs/superpowers/plans/2026-10-22-frontend-redesign.md`](../docs/superpowers/plans/2026-10-22-frontend-redesign.md).

---

## 0. TL;DR for AI agents (read this if nothing else)

1. **Never hardcode** a colour, font, spacing, radius, shadow, duration or z-index. Use a token (§3). No `#hex`, no `rgb()`, no raw `px` for spacing in feature code.
2. **Never invent a component** that exists in the kit (§5). Compose the kit; if something is missing, add it to the kit first (with all states), then use it.
3. **Garments and avatars are the hero.** UI chrome is quiet: neutral, flat, thin borders, almost no shadow. Colour on screen should come from the user's clothes.
4. **Ink is the primary action.** Brass (gold) is a rare accent, never a button fill on the web light theme.
5. **Every screen ships all states**: loading (skeleton), empty, error, offline/stale, success, disabled. A screen without them is not done.
6. **Every async job has the 4-state pattern** (§7.1): queued → processing → done / failed. Never a bare spinner for >1 s work.
7. **Accessible by default**: WCAG 2.2 AA, 44 pt / 44 px touch targets, visible focus, labels, reduced-motion. Not an afterthought (§9).
8. **Both themes** (light + dark) must work on both platforms. Test both.
9. **Copy is calm, specific and human** (§8). No exclamation marks, no "Oops!", no jargon, no raw error codes.
10. Finish with the checklist in §11.

---

## 1. Brand & personality

> **Logo:** mark A, the hanger (chosen 2026-10-22). Master drafts: `docs/brand/logo-options/mark-a-hanger.svg`; final outlined assets will live in `packages/ui/src/brand/`. Ink stroke 2.5/64 units, brass dot at the hook tip; one colour (`text`) plus the brass dot. Wordmark: Cormorant Garamond 600, uppercase, +0.16 em tracking, set beside the mark. Minimum size 16 px; clear space = hook diameter on all sides. Use `currentColor` so it follows the theme; never recolour the dot. Trademark search pending (fallbacks: A2 S-hanger, B arch-S). Do not invent other logos in UI code.

**Séréndeva = quiet luxury for your own wardrobe.** A personal stylist who is discreet, precise and never loud. Think editorial fashion house × premium tooling (Linear, Aesop, Apple Health), not a shopping app.

| We are | We are not |
|---|---|
| Minimal, editorial, calm | Busy, promotional, gamified |
| Warm neutrals + one metallic accent | Neon, gradients, rainbow category colours |
| Confident whitespace | Dense dashboards on the consumer side |
| Precise (tabular numbers, aligned grids) | Playful/bubbly (no emoji in UI, no mascots) |
| Honest about AI (shows progress, confidence, failure) | Magic-box ("AI did it") with no feedback |

Two audiences, one language:

- **Consumer (mobile)** — emotional, image-led, gesture-driven. **Supports light and dark and follows the system setting** (manual override in Profile).
- **Vendor / B2B (web portal)** — analytical, dense where needed. Follows the system setting too; light when no preference is given. Same tokens, same type, same components; only density differs (§4.4).
- **Landing** — most editorial use of the same system; serif display type allowed at large sizes.

---

## 2. Principles (decision rules when the guide is silent)

1. **Content over chrome.** If removing a border/shadow/label loses nothing, remove it.
2. **One primary action per screen.** Exactly one filled ink button; the rest are secondary/ghost.
3. **Show system status.** AI work is slow (see `OPERATIONS_AND_RELIABILITY.md` budgets). Always say what is happening and what is next.
4. **Forgiving.** Undo over confirm dialogs; confirm only for destructive/irreversible (delete account, delete avatar). Preserve user input on errors.
5. **Privacy is visible.** Body data and photos get explicit, plain-language consent and a "why we ask" line. Show lock/consent state where body data is used. Never show body data in vendor UI (`SECURITY.md`).
6. **Progressive disclosure.** Defaults first, advanced behind "More".
7. **Consistency beats cleverness.** Same action → same component, same place, same words, on both platforms.
8. **Performance is UX.** Skeleton ≤ 100 ms, optimistic UI for cheap mutations, images sized + lazily loaded, no layout shift.

---

## 3. Design tokens (single source of truth)

Tokens live in **`packages/ui/src/tokens/`** (TypeScript, pure data, no React, no RN). Build step emits:

- `@serendeva/ui/tokens` → typed objects for React Native.
- `@serendeva/ui/tokens.css` → CSS custom properties for web (`:root` light, `[data-theme='dark']` dark).

**Never copy a token value into an app.** Change the token file; both platforms follow. Web uses CSS Modules + `var(--…)`; mobile uses `StyleSheet` + imported tokens (no Tamagui; see spec).

### 3.1 Colour — "Ink & Ivory" with a "Brass" accent

Warm neutrals (never pure `#000`/`#FFF` for page/text), one metallic accent. Contrast ratios are WCAG 2.x computed against the stated background and **must stay ≥ the stated floor** (a CI script validates the table, §10).

Semantic names are used in code; raw values only in the token file.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#FAF8F4` | `#0E0D0B` | Page background |
| `surface` | `#FFFFFF` | `#171512` | Cards, sheets, inputs |
| `surfaceMuted` | `#F2EEE7` | `#1F1C18` | Zebra rows, chips, skeleton base, hover |
| `border` | `#E5DFD4` | `#2B2721` | Decorative dividers, card outlines |
| `borderStrong` | `#8C8374` | `#6F685D` | **Input/control boundaries** (≥ 3:1 required for UI components) |
| `text` | `#16130F` | `#F5F1EA` | Body, headings (17:1) |
| `textSecondary` | `#5E574D` | `#A39B8D` | Supporting text (≥ 6:1) |
| `textTertiary` | `#70685C` | `#918979` | Captions, placeholders (≥ 4.5:1) |
| `accent` | `#7A6024` | `#C8A96E` | Links, selected state, focus ring, key figures (≥ 4.5:1 as text, also on `accentSubtle`) |
| `accentSubtle` | `#F1E9D6` | `#2A2418` | Selected-row / highlight wash |
| `primary` | `#16130F` | `#F5F1EA` | Primary button fill (ink) |
| `onPrimary` | `#FAF8F4` | `#0E0D0B` | Text on `primary` |
| `success` | `#2A7352` | `#5BBF94` | Done states (+ icon, never colour alone) |
| `warning` | `#9A5B0B` | `#E0A84A` | Needs attention |
| `danger` | `#B3372F` | `#E5736B` | Errors, destructive |
| `overlay` | `rgba(22,19,15,.48)` | `rgba(0,0,0,.64)` | Modal scrim |

Rules:

- **Contrast floors:** text 4.5:1 (large text ≥ 24 px / 19 px bold: 3:1); UI component boundaries & icons that carry meaning 3:1. `border` is decorative only, so it may be low-contrast; **inputs use `borderStrong`**.
- **Colour is never the only signal.** Status = colour + icon + text.
- **Brass budget:** at most one brass element per viewport region (a selected tab indicator, a link, a key number, the focus ring). No brass backgrounds on large areas. No gradients. Dark theme may use brass `accent` as a filled "hero" CTA only on the avatar/try-on moment (one per app flow).
- **Garment colour is user content**, not UI: don't tint images, don't put coloured overlays on them. Show garments on `surfaceMuted` or on their own transparent-background cut-out (background removal is already a pipeline step).
- **Charts:** neutrals + brass for the primary series; at most 5 series, categorical set defined in `tokens/chart.ts` (colour-blind-safe, validated). Direct labels preferred over legends.
- Existing mobile palette (`#C8A96E`, `#0D0D0D`, `#1A1A1A`, `#888888`, `#FF4444`, `#44FF44`) is **superseded**; migrate, don't extend. Pure-green `#44FF44` / red `#FF4444` fail the "quiet" brief and several contrast checks.

### 3.2 Typography

Two families, self-hosted (no runtime CDN; privacy + speed):

| Role | Family | Fallback | Used for |
|---|---|---|---|
| **Display** | **Cormorant Garamond** (500, 600) | Georgia, serif | Brand wordmark, landing hero, consumer screen titles ≥ 28 px, empty-state headlines, key moments (avatar ready) |
| **UI / body** | **Inter** (variable; 400, 500, 600) with `font-feature-settings: 'tnum', 'cv11'` for numbers | system-ui | Everything else: body, labels, buttons, tables, forms, dashboards |

Rules:

- **Serif only ≥ 24 px**, and never in dense data UI (tables, forms, charts, settings). Thin serifs are illegible small.
- Numbers in tables, prices, measurements, analytics: **tabular figures**, right-aligned.
- Web: `next/font` (self-hosted subset, `display: swap`, CSS variables `--font-display`, `--font-sans`). Mobile: `expo-font` + `@expo-google-fonts/*` loaded in the boot splash before first render (the old docs say Cormorant; it was never loaded — fixed by the rollout plan).
- Respect user font scaling on mobile (`allowFontScaling` stays on; layouts must survive 200 %). Web uses `rem`.

Type scale (size / line-height / weight / tracking). Mobile in pt, web in `rem` (1 rem = 16 px).

| Token | Size / LH | Weight | Family | Use |
|---|---|---|---|---|
| `display` | 48 / 52 | 500 | Display | Landing hero only |
| `title1` | 32 / 38 | 600 | Display | Consumer screen title, landing section |
| `title2` | 24 / 30 | 600 | Display (consumer) · Sans (portal) | Section title |
| `heading` | 20 / 28 | 600 | Sans | Card/panel title, dialog title |
| `subheading` | 17 / 24 | 600 | Sans | List-row title, form section |
| `body` | 16 / 24 | 400 | Sans | Default text |
| `bodySmall` | 14 / 20 | 400 | Sans | Secondary text, table cells (portal) |
| `label` | 14 / 20 | 500 | Sans | Buttons, form labels, tabs |
| `caption` | 12 / 16 | 400 | Sans | Metadata, helper text (never below 12) |
| `overline` | 11 / 16 | 600, +0.08 em, UPPERCASE | Sans | Eyebrow labels, sparingly |

Max line length 70 characters for prose. Sentence case everywhere (no Title Case, no ALL CAPS except `overline`).

### 3.3 Spacing, layout, radius, elevation, motion, z-index

**Spacing** — 4 px base: `space-0 0 · 1 4 · 2 8 · 3 12 · 4 16 · 5 20 · 6 24 · 8 32 · 10 40 · 12 48 · 16 64 · 24 96`. (Old names `xs…xxl` map to 1,2,4,6,8,12 and are deprecated.) Gaps between related items 8–12; between groups 24–32; section padding 48–96 (landing) / 24–32 (portal).

**Layout**

- Mobile: 16 pt screen gutter (20 on tablets), safe-area aware, bottom tab bar max 5 items, primary action reachable with the thumb (bottom sheet / sticky footer), horizontal image rails for garments.
- Web breakpoints: `sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536`. Mobile-first CSS. Content max-width `76rem` (landing), `90rem` (portal). 12-col grid, 24 px gutter. Portal sidebar 240 px (collapses to icons at `lg-`, drawer at `md-`).

**Radius** — `sm 4` (tags, inputs inner), `md 8` (inputs, buttons, chips), `lg 16` (cards, sheets, images), `xl 24` (modals on mobile top corners), `full` (avatars, pills). One radius family — no per-component invention. Image corners = card corners.

**Elevation** — flat by default. Hierarchy comes from background step (`bg → surface → surfaceMuted`) and 1 px `border`. Shadows only for floating layers:

| Level | Use | Value (light) |
|---|---|---|
| `0` | Everything default | none |
| `1` | Sticky header on scroll, popover | `0 1px 2px rgba(22,19,15,.06), 0 4px 12px rgba(22,19,15,.06)` |
| `2` | Dialog, bottom sheet | `0 8px 32px rgba(22,19,15,.16)` |

In dark theme prefer a lighter surface + border over a shadow.

**Motion** — purposeful, fast, subtle. Durations `instant 100 · quick 150 · normal 250 · slow 400 ms`. Easing: `standard cubic-bezier(.2,0,0,1)` (most), `decelerate (0,0,0,1)` (enter), `accelerate (.3,0,1,1)` (exit). Animate opacity/transform only (never layout). **`prefers-reduced-motion` / `AccessibilityInfo.isReduceMotionEnabled`** → replace movement with fade ≤ 100 ms. Signature moments allowed to be richer (≤ 600 ms): avatar reveal, try-on outfit swap. No looping decorative animation; shimmer for skeletons only.

**z-index** — `base 0 · sticky 10 · dropdown 20 · overlay 30 · modal 40 · toast 50`.

**Iconography** — Lucide (`lucide-react`, `lucide-react-native`): 24 px grid, **1.5 px stroke**, `currentColor`, rounded caps. No filled icons except the selected tab state. No emoji in product UI. Icon-only buttons need an accessible label + tooltip (web).

**Imagery** — Garment cards 4:5, avatar stage 3:4, catalogue thumbnails 1:1 (portal). Always set intrinsic size + blurhash/solid `surfaceMuted` placeholder; `next/image` / expo-image with caching. Alt text from garment name/category (never "image").

---

## 4. Layout patterns

### 4.1 Mobile (consumer)

Bottom tabs: **Wardrobe · Outfits · Avatar/Try-on · Calendar · Profile** (max 5). Titles are `title1` serif, large, collapsing on scroll. Full-bleed imagery, 16 pt gutters, sheets (bottom, `xl` top radius, drag handle) for pickers and detail actions. Haptics (via `HapticsBridge`): light on selection, success on job done, warning on error — never decorative.

### 4.2 Portal (web, vendor)

Left sidebar (logo wordmark in Display, nav in Sans `label`), top bar with breadcrumb + account menu, content on `bg`, panels as `surface` cards with 1 px `border`. Page header = `title2` + one-line description + primary action right-aligned. Tables are the workhorse (§5.3).

### 4.3 Landing

Editorial: large serif display, generous whitespace (96 px sections), two-column image/copy splits, one CTA per section, images with `lg` radius. Sticky translucent nav. No carousels, no auto-playing media.

### 4.4 Density

`comfortable` (consumer, landing) vs `compact` (portal tables/forms): compact reduces row height 48→36 px, control height 44→36 px, `body`→`bodySmall`. Density is a prop on the kit, never forked styles. **Touch targets stay ≥ 44 on touch devices regardless of density.**

---

## 5. Component kit

One kit per platform with the **same names, props and behaviour** (React Native in `apps/mobile/src/design-system/components/`, DOM in `apps/web/src/components/ui/`). A component is "done" only when it has: all variants, all states (default, hover*, focus-visible, pressed, disabled, loading, error), both themes, a11y role/label, a unit test, and a section in the web `/design` gallery (dev-only route) or the mobile design gallery screen (dev builds).

Props use `readonly`, explicit return types, no `any`. Variants are **closed unions**, never free `className`/`style` escapes in feature code.

### 5.1 Core set (build in this order)

| Component | Variants / notes |
|---|---|
| `Button` | `primary` (ink fill), `secondary` (surface + `borderStrong`), `ghost`, `danger`; sizes `md` (44) / `sm` (36); `loading` keeps width and blocks presses; icon-left/right; full-width on mobile forms. **One `primary` per screen.** |
| `IconButton` | `ghost`/`secondary`; mandatory `label` |
| `Input`, `TextArea`, `Select`, `Checkbox`, `Switch`, `Radio`, `SegmentedControl` | Label above, helper below, error replaces helper (icon + text, `aria-describedby`), 44 px, `borderStrong` boundary, `accent` focus ring 2 px + 2 px offset. Never placeholder-as-label. |
| `FormField` | Wraps label/control/helper/error; used with React Hook Form + Zod |
| `Card` | `surface` + 1 px `border` + `lg` radius; `interactive` variant lifts border to `borderStrong` on hover/press |
| `Badge`/`Tag` | neutral, accent, success, warning, danger; always text (+ optional icon) |
| `Chip` | Selectable filter (category, season); selected = `accentSubtle` + `accent` border |
| `Avatar` (user) | initials fallback, `full` radius |
| `Skeleton` | `surfaceMuted` base, 1.2 s shimmer, matches the final layout exactly |
| `EmptyState` | Display headline (consumer) / Sans heading (portal) + one sentence + one action |
| `ErrorState` | Message from §8 + retry; never raw codes |
| `Toast` / `Snackbar` | Non-blocking, 4 s, top (web) / bottom above tabs (mobile), `aria-live=polite`, one action max |
| `Dialog` / `BottomSheet` | Focus trap, ESC/back closes, scrim `overlay`, destructive confirm uses `danger` button and names the thing being deleted |
| `Tabs`, `Breadcrumb`, `Pagination` (portal), `Menu`/`Dropdown`, `Tooltip` (web), `Progress` | Accessible keyboard behaviour (web) via headless primitives (§10) |
| `Table` (portal) | Sticky header, sortable columns (aria-sort), right-aligned tabular numbers, row hover `surfaceMuted`, density prop, empty/loading/error states, server pagination (≤ 100/page, matches API) |
| `JobStatus` | The async pattern component (§7.1) |
| `PrivacyNote` | Lock icon + one-line "why we ask / how it's used" for consent and body data |
| `Stat` | Label + `heading`-size tabular value + optional delta; used by portal analytics |
| `GarmentCard`, `OutfitCard` | 4:5 image on `surfaceMuted`, name `subheading`, meta `caption`; skeleton twin |

### 5.2 Buttons & copy

Label = verb + object, sentence case, ≤ 3 words: "Add garment", "Create avatar", "Save outfit". Never "Submit", "OK", "Click here". Destructive: "Delete avatar", not "Yes".

### 5.3 Tables & data (portal)

Default sort stated visibly; filters above the table as `Chip`s/`Select`; bulk actions appear in a bar when rows are selected; rows are links to detail where applicable. **Analytics buckets suppressed by k-anonymity** (`ANALYTICS_K_ANONYMITY_MIN = 20`) render as a hatched neutral cell/bar with the text "Not enough data to show" and **no number** (the API sends no number; never infer one, never render complementary hints). Charts: Recharts themed from `chart` tokens; every chart has a text summary or table alternative.

---

## 6. Screen anatomy & navigation patterns

- Every screen: header (title, optional back/actions) → content → optional sticky footer action. Back is always top-left (iOS/web) or system back (Android); modals have an explicit close.
- Lists: pull-to-refresh (mobile), cursor/page pagination, skeleton rows of the same height, virtualised (`FlashList`) when > 30 items.
- Forms: single column, validate on blur + on submit, focus first invalid field, summary on top for >3 errors, preserve input on failure, disable submit only while submitting (not for invalid — show why instead).
- Search/filter state persists in the URL (web) / navigation params (mobile).
- Deep links (`linkingConfig`) must land on a fully-rendered screen with its own loading state.

---

## 7. Domain patterns (Séréndeva-specific — keep consistent)

### 7.1 Async AI jobs (garment processing, avatar generation, try-on, catalog processing)

Jobs are queued to BullMQ and may take tens of seconds to minutes on a CPU worker (`OPERATIONS_AND_RELIABILITY.md`). The UI is driven by REST + the WebSocket events registry (`job:completed`, `job:failed`; `CONTRACTS_AND_EVENTS.md`), with `GET /jobs/:id` / `GET /jobs?status=active` as reconcile fallback.

`JobStatus` states and what the user sees:

| State | UI | Copy example |
|---|---|---|
| `queued` | Skeleton of the result + subtle "Waiting" badge | "In line — usually under a minute." |
| `processing` | Skeleton + determinate progress **only if the API provides one** (it does not today: use indeterminate) + what is happening | "Removing the background…" |
| `completed` | Content cross-fades in (≤ 400 ms), success haptic, toast only if user left the screen | "Your shirt is ready." |
| `failed` | `ErrorState` in place with **retry**, generic user-safe message (the API already withholds internals) | "We couldn't process this photo. Try a clearer, well-lit one." |
| `stale/offline` | Last known data + "Updating when you're back online" | — |

Users can leave the screen; completion arrives as in-app toast/push. Never block navigation on a job. Never show a blocking full-screen spinner.

### 7.2 Avatar / try-on

The stage is a calm `surfaceMuted` backdrop, avatar centred, controls at the bottom in a sheet. The reveal when generation completes is the one place for a richer motion (≤ 600 ms) and the single allowed filled-brass CTA ("Try on"). Provide a non-3D fallback image if WebGL/native view fails.

### 7.3 Consent & body data

Before capturing/entering body data: dedicated screen — what is collected, why, retention (photos are transient — say so), a clear "Not now" path that leaves the app useful, and a revoke entry in Profile. API returns `403 CONSENT_REQUIRED` → route to this screen, then resume the original action. Never pre-tick consent. Body data/photos/measurements **never** appear in vendor/portal UI.

### 7.4 Wardrobe

Grid of `GarmentCard`s, filter `Chip` row (category, season, colour as a neutral swatch dot + name — swatches are user data, the only place saturated colour appears in chrome), add flow = camera/gallery → upload → `JobStatus` card appears at top of grid immediately (optimistic).

### 7.5 Vendor catalog (portal)

Table + detail drawer; upload with drag-drop (keyboard-operable alternative), per-item `JobStatus`, size-chart upload with inline validation, one-time API key shown once with a copy button and an unmissable "You won't see this again" notice.

### 7.6 Account deletion & destructive flows

Re-authentication step (matches `DELETE /users/me`), plain statement of the 30-day grace/purge, typed confirmation of the account email, `danger` button, then a confirmation screen that explains how to reactivate.

---

## 8. Voice & microcopy

Tone: **calm, specific, warm, brief.** Second person. Say what happened, why it matters, what to do next. No blame, no exclamation marks, no "Oops", no emojis, no jargon (say "photo", not "payload"; "couldn't save", not "request failed").

- **Errors:** map API `error.code` → friendly message in one place per app (`error-messages.ts`), never show `error.code`, stack, or HTTP status. Unknown code → "Something went wrong on our side. Please try again." plus retry.
- **Empty states:** invite, don't scold: "Your wardrobe is empty. Add your first piece to begin." + `Add garment`.
- **Numbers & dates:** locale-formatted via `@serendeva/utils`; measurements show unit; currency from `Decimal` strings formatted with `Intl.NumberFormat` (never float math in UI).
- All strings live in the app's copy module (kept ready for i18n); no string concatenation for sentences with variables.

---

## 9. Accessibility (non-negotiable, WCAG 2.2 AA)

- Contrast per §3.1; focus always visible (never `outline: none` without replacement); focus order = visual order.
- Touch/click targets ≥ 44 × 44 (min 24 × 24 with spacing for dense desktop controls per WCAG 2.5.8, but prefer 36+).
- Semantic HTML first (`button`, `nav`, `main`, `table`, headings in order); ARIA only to fill gaps. RN: `accessibilityRole`, `accessibilityLabel`, `accessibilityState`, grouped content, `accessible` on cards.
- Forms: programmatic labels, errors announced (`aria-live` / `accessibilityLiveRegion`), required marked in text.
- Motion: reduced-motion respected (§3.3); no flashing > 3 Hz.
- Dynamic type / 200 % zoom / 320 px reflow without loss.
- Screen-reader parity for images (alt), 3D stage (text summary of the outfit), charts (table alternative), toasts (polite live region).
- Test with: keyboard only (web), VoiceOver/TalkBack spot check on key flows, axe in Playwright, `eslint-plugin-jsx-a11y` (web), `eslint-plugin-react-native-a11y` (mobile).

---

## 10. Implementation rules (how code must be written)

**Web (`apps/web`)**

- CSS Modules + CSS variables from `tokens.css` (per `TECH_STACK.md`). No Tailwind, no CSS-in-JS, no inline `style` for visual values (only for truly dynamic values like computed width).
- Stylelint blocks raw colours, `px` spacing outside tokens, and `!important`. Class names `camelCase` in modules.
- Theme via `data-theme="light|dark"` on `<html>`, defaulting to `prefers-color-scheme`, user override stored in a cookie (no flash: set before paint in `layout.tsx`).
- Complex accessible widgets (Dialog, Menu, Select, Tabs, Tooltip, Popover, Toast) use **Radix UI primitives** (unstyled, tested a11y) styled with our tokens — don't hand-roll focus traps. Plain controls are native elements.
- Server Components by default; `'use client'` only for interactivity. Fonts through `next/font`. Images through `next/image`.
- Data tables: TanStack Table; charts: Recharts (both already in `TECH_STACK.md`); forms: React Hook Form + Zod from `@serendeva/types`.

**Mobile (`apps/mobile`)**

- `StyleSheet.create` with imported tokens; no inline literal colours/sizes. Components stay in `design-system/` (presentational, zero business logic); features compose them.
- Theme via a `ThemeProvider` + `useTheme()` returning the semantic colour map (follows the system via `useColorScheme`, live-updating; optional user override persisted in MMKV). Navigation theme derives from it (`navigationTheme` becomes a function of theme).
- `expo-image` for images, `FlashList` for long lists, `react-native-reanimated` for motion with reduced-motion checks, `react-native-safe-area-context` everywhere.

**Shared**

- Tokens only from `@serendeva/ui`. Types only from `@serendeva/types`. No cross-app imports.
- Lint rules (added in rollout phase 1) fail the build on raw colour literals in feature code.
- A CI script computes contrast for every `text/bg` and `accent/bg` pair in the token file and fails below the floors in §3.1.
- Adding a component = kit file + test + gallery entry + (if new token) token PR first.

---

## 11. Definition of Done for any UI change

- [ ] Uses tokens and kit components only; no raw colours/spacing/fonts
- [ ] Light **and** dark checked (screenshots in PR)
- [ ] Loading, empty, error, offline, disabled states exist
- [ ] Async work uses `JobStatus` pattern; no blocking spinner
- [ ] Keyboard (web) / screen-reader labels (mobile) verified; axe clean; contrast OK
- [ ] 320 px / small-phone and large-text layouts hold
- [ ] Copy follows §8; errors mapped, no codes shown
- [ ] One primary action; brass budget respected
- [ ] No body data / secrets in UI, logs or analytics events
- [ ] Unit test (+ Playwright for portal flows); `pnpm lint && pnpm typecheck && pnpm test` green
- [ ] `PROGRESS.md` ticked + Changelog line; this doc updated if a rule or token changed

---

## 12. Governance

- This file + `packages/ui/src/tokens/` are the only places design decisions live. A design change is a PR that edits both and says why; no silent drift in feature code.
- Deviations need a one-line `// design-exception: <reason>` comment and a mention in the PR.
- Reviewers (human or AI) check §11 on every UI PR; AI agents must read §0 before starting.
