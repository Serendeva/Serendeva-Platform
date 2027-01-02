# Séréndeva — Design System & UI/UX Guidelines ("Atelier")

> **Authoritative** for every pixel a user sees: mobile app, B2B web portal, public landing page. Read this **before** writing or changing any UI. If code and this doc disagree, this doc wins (fix the code) unless `PROGRESS.md` says the migration has not reached that screen yet.
>
> **Visual source of truth:** Figma file *Serendeva Canvas* (`uWQX19w9q4AVLjTjzhHEHs`), page **Séréndeva v2**, frame **Web-Dilma** (node `248:147`). This doc is that frame written down as rules and tokens. Where this doc is silent, open the frame and copy it. The earlier v2 component sheets ("Ink & Ivory + Brass", Cormorant, hanger logo, hairline-only elevation) are **superseded** by Web-Dilma; do not mix the two looks.
>
> Rationale, rejected alternatives and open decisions: [`docs/superpowers/specs/2026-10-22-frontend-redesign-design.md`](../docs/superpowers/specs/2026-10-22-frontend-redesign-design.md). Rollout: [`docs/superpowers/plans/2026-10-22-frontend-redesign.md`](../docs/superpowers/plans/2026-10-22-frontend-redesign.md).

---

## 0. TL;DR for AI agents (read this if nothing else)

1. **Never hardcode** a colour, font, spacing, radius, shadow, duration or z-index. Use a token (§3). No `#hex`, no `rgb()`, no raw `px` for spacing in feature code.
2. **Never invent a component** that exists in the kit (§5). Compose the kit; if something is missing, add it to the kit first (with all states), then use it.
3. **The look is "warm ivory, black ink, soft 20 px shapes".** Page `#FAF9F5`, text black, secondary text `#5E5E5B`, every card/image/button has the **20 px** radius and the one soft shadow (§3.3). Headings are **Playfair Display**, everything else **Inter**.
4. **Black is the primary action** (pill-ish, 20 px radius, white 12 px tracked label). On black bands the button inverts to white. Champagne (`#D6C4AA`) is an accent for eyebrow labels and the avatar/try-on moment, never a large fill.
5. **Garments and avatars are the hero.** Chrome stays quiet. Colour on screen comes from the user's clothes and the editorial photography.
6. **Every screen ships all states**: loading (skeleton), empty, error, offline/stale, success, disabled.
7. **Every async job has the 4-state pattern** (§7.1): queued → processing → done / failed. Never a bare spinner for > 1 s work.
8. **Accessible by default**: WCAG 2.2 AA, 44 pt / 44 px touch targets, visible focus, labels, reduced motion (§9). Where the Figma frame fails contrast, §3.1 lists the compliant substitute — use that.
9. **Light is the designed theme** (that is what Web-Dilma shows); a derived dark theme exists in the tokens for OS-dark users (§3.1). New work is designed light first, then checked in dark.
10. **Copy is calm, specific and human** (§8). No exclamation marks, no "Oops!", no jargon, no raw error codes.
11. Finish with the checklist in §11.

---

## 1. Brand & personality

**Séréndeva = a digital atelier.** Quiet luxury for your own wardrobe: editorial, unhurried, precise. Think fashion house lookbook × premium tooling, not a shopping app.

| We are | We are not |
|---|---|
| Editorial, calm, warm ivory and black | Busy, promotional, gamified |
| Serif headlines, generous whitespace | Dense dashboards on the consumer side |
| Soft, large radii; one soft shadow | Hard borders, drop-shadow stacks, neon, rainbow category colours |
| Honest about AI (shows progress, confidence, failure) | Magic-box ("AI did it") with no feedback |
| Precise (tabular numbers, aligned grids) | Playful/bubbly (no emoji in UI, no mascots) |

**Wordmark (the logo).** `SÉRÉNDEVA`, uppercase, Playfair Display **SemiBold 600**, tracking −0.05 em, 32/40 in the top nav (Medium 500, 20/28 in the footer), black (`text`). That is exactly what Web-Dilma ships; there is **no symbol** next to it. Do not set it in Inter, do not add the hanger. The hanger mark A (`docs/brand/logo-options/mark-a-hanger.svg`) stays approved **only** for the app icon / favicon / splash, where a wordmark does not fit; its trademark search (WIPO, NIPO, USPTO; classes 9, 35, 42, 25) is still required before store release (fallbacks: A2 S-hanger, B arch-S). Minimum wordmark size 16 px tall.

Two audiences, one language:

- **Consumer (mobile)** — emotional, image-led, gesture-driven. Follows the system light/dark setting (manual override in Profile).
- **Vendor / B2B (web portal)** — for vendors only; analytical, dense where needed. Same tokens, type and components; only density differs (§4.4). General users never use the web app.
- **Landing (marketing and branding)** — the most editorial use of the same system: it **is** Web-Dilma (§4.3).

---

## 2. Principles (decision rules when the guide is silent)

1. **Content over chrome.** If removing a border/shadow/label loses nothing, remove it.
2. **One primary action per screen.** Exactly one black filled button; the rest are secondary/ghost.
3. **Show system status.** AI work is slow (see `OPERATIONS_AND_RELIABILITY.md` budgets). Always say what is happening and what is next.
4. **Forgiving.** Undo over confirm dialogs; confirm only for destructive/irreversible (delete account, delete avatar). Preserve user input on errors.
5. **Privacy is visible.** Body data and photos get explicit, plain-language consent and a "why we ask" line. Never show body data in vendor UI (`SECURITY.md`).
6. **Progressive disclosure.** Defaults first, advanced behind "More".
7. **Consistency beats cleverness.** Same action → same component, same place, same words, on both platforms.
8. **Performance is UX.** Skeleton ≤ 100 ms, optimistic UI for cheap mutations, images sized + lazily loaded, no layout shift.

---

## 3. Design tokens (single source of truth)

Tokens live in **`packages/ui/src/tokens/`** (TypeScript, pure data, no React, no RN). The build emits:

- `@serendeva/ui/tokens` → typed objects for React Native.
- `@serendeva/ui/tokens.css` → CSS custom properties for web (`:root` light, `[data-theme='dark']` and `prefers-color-scheme: dark` dark).

Web imports `@serendeva/ui/tokens.css` in `layout.tsx` and defines no token of its own (`globals.css` keeps only web layout values). Mobile still mirrors the values by hand in `apps/mobile/src/design-system/tokens/` until it imports `@serendeva/ui/tokens` (plan Phase 2) — **keep the two in sync; this table is the arbiter**. Never copy a token value into a component. Web uses CSS Modules + `var(--…)`; mobile uses `StyleSheet` + imported tokens (no Tamagui).

### 3.1 Colour — "Ivory & Ink" with a champagne accent

Values are lifted from Web-Dilma. Contrast ratios are WCAG 2.x against the stated background and **must stay ≥ the stated floor** (a CI script validates this table, §10).

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#FAF9F5` | `#141311` | Page background, footer, nav (nav at 80 % + blur) |
| `surface` | `#FFFFFF` | `#1D1C1A` | Alternate sections, cards, inputs |
| `surfaceMuted` | `#EEEEEA` | `#262522` | Image placeholder, skeleton base, hover, chip rest |
| `border` | `rgba(196,199,199,.2)` | `rgba(196,199,199,.14)` | Decorative hairlines (nav bottom, footer top, bento card) — decorative only |
| `borderStrong` | `#7C7C78` | `#8A8A85` | **Input/control boundaries** (≥ 3:1 required) |
| `text` | `#000000` | `#F5F3EE` | Headings and body (21:1) |
| `textSecondary` | `#5E5E5B` | `#A8A8A4` | Supporting text (6.2:1 on `bg`; 7.8:1 dark) |
| `textTertiary` | `#6B6B67` | `#8F8F8A` | Captions, placeholders (≥ 4.5:1) |
| `accent` | `#D6C4AA` | `#D6C4AA` | **Champagne.** Fills/decoration, and text **only on dark** (12.3:1 on black). **1.6:1 on ivory: never as text or a control boundary on a light surface** |
| `accentText` | `#7F6A47` | `#D6C4AA` | Champagne when it must be *read* on light: eyebrow labels, links, selected-tab label (4.9:1 on `bg`, 5.2:1 on white). Web-Dilma draws eyebrows in `#D6C4AA`; this is the compliant substitute |
| `primary` | `#000000` | `#F5F3EE` | Primary button fill (ink) |
| `onPrimary` | `#FFFFFF` | `#141311` | Text on `primary` |
| `inverse` | `#000000` | `#000000` | The full-bleed CTA band |
| `onInverse` | `#FFFFFF` | `#FFFFFF` | Heading/button on the band |
| `onInverseMuted` | `#A3A39F` | `#A3A39F` | Body on the band (8.3:1). Web-Dilma uses `#474746` (2.3:1, fails) |
| `chipFill` | `rgba(0,0,0,.10)` | `rgba(255,255,255,.12)` | Badge background (e.g. "MOBILE EXCLUSIVE") |
| `glass` | `rgba(255,255,255,.60)` + 8 px blur + `rgba(255,255,255,.40)` border | `rgba(29,28,26,.60)` + 8 px blur + `rgba(255,255,255,.10)` border | Overlay card on photography (§5.1 `GlassCard`) |
| `success` | `#1F6B46` | `#6FC29A` | Done states (+ icon, never colour alone) |
| `warning` | `#8A5A0B` | `#E0A84A` | Needs attention |
| `danger` | `#B3261E` | `#E08A82` | Errors, destructive |
| `overlay` | `rgba(0,0,0,.48)` | `rgba(0,0,0,.64)` | Modal scrim |

Rules:

- **Contrast floors:** text 4.5:1 (large text ≥ 24 px / 19 px bold: 3:1); UI component boundaries and meaningful icons 3:1. `border` is decorative, so inputs use `borderStrong`.
- **Colour is never the only signal.** Status = colour + icon + text.
- **Champagne budget:** at most one champagne element per viewport region (an eyebrow label, a selected-tab indicator, a focus ring, the Try-on CTA). No gradients anywhere (the Figma frame's "gradient" backgrounds are flat `#FAF9F5`).
- **Section rhythm on landing:** `bg` → `surface` → `bg` → `inverse` → `bg` (footer). Alternate, do not stack two sections of the same fill.
- **Garment colour is user content**, not UI: don't tint garment images, don't overlay colour on them. Show garments on `surfaceMuted` or as their own transparent cut-out.
- **Charts:** neutrals + black for the primary series, champagne `accentText` for the secondary; max 5 series, categorical set in `tokens/chart.ts` (colour-blind-safe, validated). Direct labels over legends.
- The previous palettes are **superseded**: mobile "Midnight Gold" (`#C8A96E` on `#0D0D0D`, pure red/green status colours) and web "paper/brown" (`#7F5A43`, `#F7F4EF`). Migrate, don't extend.

### 3.2 Typography

Two families, self-hosted (no runtime CDN):

| Role | Family | Fallback | Used for |
|---|---|---|---|
| **Display** | **Playfair Display** (500, 600, 700) | Georgia, serif | Wordmark, hero and section headings, big metrics, mobile screen titles |
| **UI / body** | **Inter** (400, 500, 600) with `font-feature-settings: 'tnum', 'cv11'` | system-ui | Everything else: body, labels, buttons, tables, forms, dashboards |

Type scale (size / line-height · weight · tracking). Mobile in pt, web in `rem` (1 rem = 16 px). Web column = Web-Dilma; mobile steps the large sizes down.

| Token | Web | Mobile | Weight · tracking | Family | Use |
|---|---|---|---|---|---|
| `display` | 64 / 72 | 40 / 46 | 700 · −0.02 em | Display | Landing hero, CTA band |
| `title1` | 32 / 40 | 30 / 36 | 600 | Display | Section heading, nav wordmark, mobile screen title |
| `title2` | 24 / 32 | 24 / 30 | 600 | Display (consumer) · Inter 600 (portal) | Sub-section, dialog title |
| `metric` | 40 / 48 | 32 / 38 | 700 · −0.05 em | Display | Big numbers (Fit Match 98 %, dashboard metrics) — tabular |
| `heading` | 20 / 28 | 20 / 28 | 500 | Inter | Card title (bento cards, glass card) |
| `body` | 16 / 24 | 16 / 24 | 400 | Inter | Default text, in `textSecondary` for paragraphs under headings |
| `bodySmall` | 14 / 20 | 14 / 20 | 400 | Inter | Card copy, table cells, footer links |
| `label` | 12 / 16 | 12 / 16 | 600 · +0.10 em | Inter | Buttons, nav links, eyebrow labels, field labels, table headers |
| `badge` | 10 / 15 | 10 / 15 | 400 · +0.04 em, UPPERCASE | Inter | Chip-fill badges only |

Rules:

- **Serif only ≥ 24 px**, and never in dense data UI (tables, forms, settings, chart labels). Dashboard *metrics* are the one exception (the `metric` token).
- **`label` is the signature of the system**: every button, nav link and eyebrow is 12 px semibold with 0.1 em tracking. It is not uppercased in the source copy ("Sign In", "App Store") — keep the casing the copy deck gives, do not apply `text-transform` to buttons. Eyebrows ("The Digital Mirror") likewise keep their casing.
- Numbers in tables, prices, measurements, analytics: **tabular figures**, right-aligned.
- Web: `next/font/google` (self-hosted at build, `display: swap`, variables `--font-display`, `--font-sans`). Mobile: `expo-font` + `@expo-google-fonts/playfair-display` and `@expo-google-fonts/inter`, loaded before first render with a system-font fallback if loading fails.
- Respect user font scaling on mobile (`allowFontScaling` stays on; layouts survive 200 %). Web uses `rem`.
- Max line length 70 characters for prose.

### 3.3 Spacing, layout, radius, elevation, motion, z-index

**Spacing** — 8 px grid with a 4 px half-step: `0 · 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 · 128`. Web-Dilma uses only 16 / 24 / 32 / 64 / 96 / 128 between blocks: 8–16 inside a group, 24 between cards and columns, 64 between the two columns of a split, **96** section padding (top and bottom), **128** for the CTA band. (Old mobile names `xs…xxl` = 4, 8, 16, 24, 32, 48 stay valid.)

**Layout**

- Web content max-width **1280 px** with **64 px** side padding (`rem`-based; 24 px on phones, 40 px on tablets). Bento/feature grids use the inner 1152 px. Nav is a 1280 px bar, 88 px tall, same padding.
- Landing two-column splits: equal columns, 64 px gap, copy vertically centred against a 614–716 px tall image.
- Mobile: 16 pt screen gutter (20 on tablets), safe-area aware, bottom tab bar max 5 items, primary action reachable with the thumb (sticky footer or bottom sheet).
- Portal content `90rem` max, 12-col grid, 24 px gutter. Breakpoints `sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536`, mobile-first.

**Radius** — `sm 8` (small controls, thumbnails), `md 12` (badges, inputs, chips), **`lg 20` (cards, images, buttons, glass card — the signature shape)**, `xl 28` (bottom sheets/modals top corners), `full` (avatars, status dots). Image corners = card corners. Buttons are 20 px, **not** fully round.

**Elevation** — one soft shadow carries almost everything:

| Level | Use | Value (light) |
|---|---|---|
| `0` | Page, text, nav (nav separates with a hairline + blur) | none |
| `1` | Cards, image frames, bento cards | `0 10px 40px -10px rgba(0,0,0,.08)` |
| `2` | Dialog, bottom sheet, toast, popover | `0 16px 48px -12px rgba(0,0,0,.18)` |

Cards that sit on a white section carry a 1 px `border` hairline in addition to level 1 (the bento cards). In dark theme use a lighter `surface` plus the hairline instead of a shadow. **Blur:** nav `backdrop-filter: blur(6px)` over `bg` at 80 %; `glass` cards `blur(8px)`. Provide a solid fallback where `backdrop-filter` is unsupported (and in React Native use a solid `surface` at 92 % — no real blur on Android).

**Motion** — purposeful, fast, subtle. Durations `instant 100 · quick 150 · normal 250 · slow 400 ms`. Easing: `standard cubic-bezier(.2,0,0,1)`, `decelerate (0,0,0,1)` (enter), `accelerate (.3,0,1,1)` (exit). Animate opacity/transform only. Landing sections may rise 20 px + fade once on entry (≤ 600 ms). **`prefers-reduced-motion` / `AccessibilityInfo.isReduceMotionEnabled`** → fade ≤ 100 ms only. No looping decorative animation; shimmer for skeletons only.

**z-index** — `base 0 · sticky 10 · dropdown 20 · overlay 30 · modal 40 · toast 50`.

**Iconography** — Lucide (`lucide-react`, `lucide-react-native`): 24 px grid, **1.5 px stroke**, `currentColor`, rounded caps; 22–24 px inside feature cards, 20 px in rows. No filled icons except the selected tab state. No emoji. Icon-only buttons need an accessible label (+ tooltip on web). Until Lucide is installed, `apps/web/src/components/ui/icons.tsx` holds the few glyphs used (sparkles, chart, calendar, camera, shield, trash).

**Imagery** — Editorial photography, warm neutral palette (creams, beiges, charcoals) — see the prompts in the Figma frame's image layer names. Landing images are 20 px-radius frames with level 1 shadow, `object-fit: cover`, always with intrinsic size + `surfaceMuted` placeholder. Garment cards 4:5, avatar stage 3:4, catalogue thumbnails 1:1. Alt text from content (never "image").

### 3.4 Swatch palettes (user data, outside `Colours`)

A person's own colours are not chrome, so they are not in the theme and do not change with light/dark. The one palette today is the **skin tones** offered by Edit profile (mobile: `SKIN_TONES` in `design-system/tokens/skinTones.ts`, which is why feature code needs no colour literal): eight named swatches from light to deep (Porcelain `#F3DFD0`, Fair `#E8C4A8`, Light `#D9A67D`, Medium `#C68642`, Tan `#A6693A`, Brown `#7F4F2B`, Deep `#5A3820`, Ebony `#3A2416`) plus "Not set" (sends `null`). A saved tone that is not in the list is shown as "Current" so it is never lost silently. Swatches are 44 pt radio targets; the selected one is a thick ring (never colour alone); each has its name as accessible label. The copy says what the tone is for: colour-matching the avatar and suggestions. A new palette gets the same treatment: a named const beside the tokens, its own test (valid `#RRGGBB`, accepted by the API schema), and a line here.

The second palette is **colours to avoid** (mobile: `SWATCH_COLOURS` in `design-system/tokens/swatchColours.ts`): twelve named swatches (Black, Grey, White, Beige, Brown, Red, Orange, Yellow, Green, Blue, Purple, Pink) in upper-case `#RRGGBB`, the most the API keeps in `dislikedColors`. It is multi-select, so a chosen swatch shows a **tick** (black or white, whichever reads on the colour) as well as the thick ring, never colour alone; each swatch is a 44 pt `checkbox` labelled with its name, which is also shown under it. A saved colour that is not in the list is shown as "Other colour #RRGGBB" so saving never drops it. Style preferences (a Profile row) and the first-run flow share one `StylePicker`.

---

## 4. Layout patterns

### 4.1 Mobile (consumer)

Bottom tabs, exactly these labels: **Wardrobe · Outfits · Avatar · Calendar · Profile** (max 5; the Avatar tab holds "Today's outfit" and the try-on stage, so the old "Try On" label is retired). Active tab: `text` icon + label with a small `accentText` dot or label colour; inactive `textSecondary`. Screen titles are `title1` Playfair, left-aligned, 16 pt gutter. Full-bleed imagery, 20 px-radius cards on `surface`, hairline `border` + level 1. Sheets (bottom, `xl` top radius, drag handle) for pickers and detail actions. Primary action is a full-width black 20 px button in a sticky footer (`bg` at 92 % so content scrolls beneath). Haptics via `HapticsBridge`: light on selection, success on job done, warning on error — never decorative. Screen-by-screen layouts: §13.

### 4.2 Portal (web, vendor)

Same top bar as the landing: wordmark left, `label` links centre, a black pill action right, `bg` at 80 % + blur + bottom hairline, sticky. Below it, a `title1` page header with a `textSecondary` one-liner and the one primary action right-aligned. Content on `bg`, panels as `surface` cards (20 px, hairline + level 1). Metrics use the `metric` token; tables are the workhorse (§5.3). A left sidebar is a later option for ≥ 8 nav items; until then the top bar scales.

### 4.3 Landing — Web-Dilma, section by section

| # | Section | Background | Layout |
|---|---|---|---|
| 1 | **Nav** | `bg` 80 % + 6 px blur, hairline bottom, sticky, 88 px | Wordmark · links (Features, Styling, About — `label`, `textSecondary`; Figma says "Sustainability" but there is no such section) · black "Sign In" button |
| 2 | **Hero** | `bg`, top padding 120 (clears the nav), min-height 819 | Two equal columns, 24 gap, vertically centred. Left: `display` heading "Your Wardrobe, Refined." (max 512 w) → 16/24 `textSecondary` paragraph (max 448 w) → two black buttons ("Create account", "Sign In"; Figma shows "App Store" / "Google Play" — swap back once the apps are published) 16 gap. Right: 716 px-tall editorial photo, 20 px radius, level 1 |
| 3 | **Feature 1 — The Digital Mirror** | `surface`, py 96 | Two equal columns, 64 gap, centred. Left: 614 px-tall image (on `surfaceMuted`). Right: champagne eyebrow (`accentText`) → `title1` "Precision Drape, Perfect Fit." → body copy (max 448) |
| 4 | **Feature 2 — Personal Couturier** (bento) | `bg`, py 96, 1152 inner | Centred eyebrow + `title1`. 3-column grid, 24 gap, 600 tall: a 2-col photo with a **GlassCard** pinned bottom-left (32 inset, 320 w: icon + "Outfit Suggested" `heading` + "MOBILE EXCLUSIVE" `badge`; below, "Occasion / Gala Dinner" left and `metric` "98%" + "Fit Match" right), plus a right column of two stacked **BentoCard**s (icon, `heading`, `bodySmall` copy, optional `badge` like "APP FEATURE") |
| 5 | **CTA band** | `inverse`, px 256, py 128 | Centred `display` heading in white, `onInverseMuted` paragraph (max 512), two **white** buttons (32 × 16 padding, 48 tall) |
| 6 | **Footer** | `bg`, hairline top | Wordmark (20/28 Medium) · `bodySmall` links to pages that exist (Dashboard, Catalog, Sign In; add Terms / Privacy / Contact / Press when those pages exist) · © line, all in a 1280 row, px 64, py 48 |

Mobile-web collapse: columns stack (image after copy), `display` 40/46, section py 64, px 24; nav links hide behind a menu button; bento becomes one column; the CTA band px 24. One CTA per section. No carousels, no auto-playing media. Landing copy is product copy: **what it says must be true** (e.g. say "available on mobile", and keep "Sign In" pointing at the real portal sign-in).

### 4.4 Density

`comfortable` (consumer, landing) vs `compact` (portal tables/forms): compact reduces row height 52→40 px, control height 44→36 px, `body`→`bodySmall`. Density is a prop on the kit, never forked styles. **Touch targets stay ≥ 44 on touch devices regardless of density.** Note: Web-Dilma's own buttons are 40 px tall — on touch devices they render at 44.

---

## 5. Component kit

One kit per platform with the **same names, props and behaviour** (React Native in `apps/mobile/src/design-system/components/`, DOM in `apps/web/src/components/ui/`). A component is "done" only when it has: all variants, all states (default, hover*, focus-visible, pressed, disabled, loading, error), both themes, a11y role/label, a unit test, and an entry in the web `/design` gallery (dev-only) or the mobile design gallery (dev builds).

Props use `readonly`, explicit return types, no `any`. Variants are **closed unions**, never free `className`/`style` escapes in feature code.

### 5.1 Core set (build in this order)

| Component | Variants / notes |
|---|---|
| `Button` | `primary` (black fill, white `label`), `inverse` (white fill, black label — on `inverse` bands only), `secondary` (transparent + 1 px `text` border), `ghost` (text only), `danger`. Sizes `md` (44; 40 allowed on desktop nav) / `lg` (48; CTA band) / `sm` (36). Radius `lg` (20). Padding 24 × 12 (`lg`: 32 × 16). `loading` keeps width and blocks presses; **one `primary` per screen** |
| `IconButton` | `ghost`/`secondary`; mandatory `label` |
| `SearchField` | Mobile. One line on `surface`, `borderStrong` hairline (2 px `text` border while focused), `md` radius, 48 high: a Lucide `search` icon, the text (`returnKeyType="search"`, no autocorrect), and a clear (`x`) control that appears once there is text (44 × 44, "Clear search", puts the focus back in the field). Props: `value`, `onChangeText`, **`accessibilityLabel` (required: there is no visible label)**, `placeholder`, `maxLength`, `onSubmit`, `disabled` (dimmed, not editable). The caller decides when to search (debounce) |
| `Input`, `TextArea`, `Select`, `Checkbox`, `Switch`, `Radio`, `SegmentedControl` | Label above (`label` token, `textSecondary`), helper below, error replaces helper (icon + text, `aria-describedby`), 48 high (44 min), `md` radius, `surface` fill, 1 px `borderStrong`, focus = 2 px `text` outline + 2 px offset. Never placeholder-as-label |
| `FormField` | Wraps label/control/helper/error; used with React Hook Form + Zod |
| `Card` | `surface`, `lg` radius, hairline `border`, level 1; `interactive` variant raises to level 2 on hover/press |
| `BentoCard` | `Card` with icon (24, `text`), `heading` title, `bodySmall` `textSecondary` copy, optional `badge` top-right; 33 px padding on web (24 on mobile) |
| `GlassCard` | The `glass` token over photography; 25 px padding, `lg` radius, sits inside an image frame. Never used on plain backgrounds |
| `Badge` | `chipFill` background, `md` radius, `badge` type (10/15 uppercase). Status tones (`success`, `warning`, `danger`) use the tone colour as text on a 12 % tint, always with text |
| `Chip` | Selectable filter (category, season). Rest: `surface` + hairline `border`, `text`. Selected: `primary` fill + `onPrimary` text. Pill (`full`) radius. 36 high, 44 touch target. Optional `accessibilityLabel` replaces the spoken label ("Sort: Newest", "Filter: 2 active") |
| `Avatar` (user) | initials fallback, `full` radius |
| `Skeleton` | `surfaceMuted` base, 1.2 s shimmer, matches the final layout exactly |
| `EmptyState` | `title2` Playfair headline + one sentence + one action |
| `ErrorState` | Message from §8 + retry; never raw codes |
| `Toast` / `Snackbar` | Level 2, `lg` radius, `surface`, 4 s, top (web) / bottom above tabs (mobile), `aria-live=polite`, one action max |
| `Dialog` / `BottomSheet` | Focus trap, ESC/back closes, scrim `overlay`, `xl` radius; destructive confirm uses `danger` and names the thing being deleted· **Mobile `BottomSheet`** (`visible`, `title`, `onClose`, `children`): built on the platform `Modal` (no sheet library), so the screen behind is inert and Android back closes it; `overlay` scrim (a tap closes it; hidden from screen readers so "Close" is announced once), `xl` top radius, level-2 elevation, handle, `h2` title with a 44 × 44 Close control, safe-area bottom padding, content scrolls past 85 % of the screen height, `accessibilityViewIsModal`; slides up, or just appears under reduced motion; screen-reader focus moves to the title on open and returns to `returnFocusTo` (the opener) on close |
| `Tabs`, `Breadcrumb`, `Pagination` (portal), `Menu`/`Dropdown`, `Tooltip` (web), `Progress` | Accessible keyboard behaviour (web) via headless primitives (§10). Progress bar = 2 px `text` on `surfaceMuted` |
| `Table` (portal) | In a `Card`; header row `label` token in `textSecondary`; hairline row dividers; sticky header; sortable (`aria-sort`); right-aligned tabular numbers; row hover `surfaceMuted`; density prop; empty/loading/error states; server pagination (≤ 100/page) |
| `JobStatus` | The async pattern component (§7.1) |
| `PrivacyNote` | Lock icon + one line "why we ask / how it's used" on `surfaceMuted`, `md` radius |
| `SuppressedValue` (portal) | A bucket withheld by k-anonymity (§5.3): "Not enough data to show" in `bodySmall` `textSecondary` on hatched `surfaceMuted`, `md` radius; no number. Its words are `SUPPRESSED_COPY` (`content/kit.ts`) |
| `Stat` | `label` caption + `metric` value + optional delta; portal analytics and dashboard. With `isSuppressed` it shows `SuppressedValue` in place of the figure and no delta (§5.3). **Mobile `Stat`** (`label`, `value`, optional `detail`): a tile on `surface` with a hairline `border` and `lg` radius; the `metric` figure (tabular; one line, shrinks to half size to stay inside a narrow tile) over a `caption` `detail` ("of 10") over the `caption` label in `textSecondary`, which wraps; one accessibility element read as "label, value detail". Tiles share a row with `flex: 1` |
| `GarmentCard`, `OutfitCard` | `Card` with 4:5 image on `surfaceMuted`, name `heading`-sized-down (16/24 600 Inter), meta `bodySmall` `textSecondary`; skeleton twin |
| `SiteNav`, `SiteFooter`, `CtaBand`, `Eyebrow` | Landing/portal frame parts (§4.3); `Eyebrow` = `label` in `accentText` |

### 5.2 Buttons & copy

Label = verb + object, ≤ 3 words: "Add garment", "Create avatar", "Save outfit". Never "Submit", "OK", "Click here". Destructive: "Delete avatar", not "Yes". Store buttons ("App Store" / "Google Play", plain text until official badges are licensed) appear only once the apps are published; until then the landing uses "Create account" / "Sign In".

### 5.3 Tables & data (portal)

Default sort stated visibly; filters above the table as `Chip`s/`Select`; bulk actions appear in a bar when rows are selected; rows link to detail where applicable. **Analytics buckets suppressed by k-anonymity** (`ANALYTICS_K_ANONYMITY_MIN = 20`) render as a hatched `surfaceMuted` cell/bar with the text "Not enough data to show" and **no number** (`SuppressedValue` on the portal; the API sends no number; never infer one, never render complementary hints, a place among the counts included: the API lists withheld buckets after the visible ones, by name). Charts: Recharts themed from `chart` tokens; every chart has a text summary or table alternative.

---

## 6. Screen anatomy & navigation patterns

- Every screen: header (title, optional back/actions) → content → optional sticky footer action. Back is top-left (iOS/web) or system back (Android); modals have an explicit close.
- Lists: pull-to-refresh (mobile), cursor/page pagination, skeleton rows of the same height, virtualised (`FlashList`) when > 30 items.
- Forms: single column, validate on blur + on submit, focus first invalid field, summary on top for > 3 errors, preserve input on failure, disable submit only while submitting (not for invalid — show why instead).
- Search/filter state persists in the URL (web) / navigation params (mobile).
- Deep links (`linkingConfig`) must land on a fully-rendered screen with its own loading state.

---

## 7. Domain patterns (Séréndeva-specific — keep consistent)

### 7.1 Async AI jobs (garment processing, avatar generation, try-on, catalog processing)

Jobs are queued to BullMQ and may take tens of seconds to minutes on a CPU worker (`OPERATIONS_AND_RELIABILITY.md`). The UI is driven by REST + the WebSocket events registry (`job:completed`, `job:failed`; `CONTRACTS_AND_EVENTS.md`), with `GET /jobs/:id` / `GET /jobs?status=active` as the reconcile fallback.

| State | UI | Copy example |
|---|---|---|
| `queued` | Skeleton of the result + `Badge` "Waiting" | "In line — usually under a minute." |
| `processing` | Skeleton + indeterminate 2 px progress (the API sends no percentage today) + what is happening | "Removing the background…" |
| `completed` | Content cross-fades in (≤ 400 ms), success haptic, toast only if the user left the screen | "Your shirt is ready." |
| `failed` | `ErrorState` in place with **retry**, generic user-safe message | "We couldn't process this photo. Try a clearer, well-lit one." |
| `stale/offline` | Last known data + "Updating when you're back online" | — |

Users can leave the screen; completion arrives as in-app toast/push. Never block navigation on a job. Never show a blocking full-screen spinner.

### 7.2 Avatar / try-on

The stage is a calm `surfaceMuted` 20 px-radius panel, avatar centred, outfit pieces and controls in a `Card` beneath. The reveal when generation completes is the one place for richer motion (≤ 600 ms) and the **single allowed champagne-filled CTA** ("Try on": `accent` fill, `#000` text, 12.3:1). Provide a non-3D fallback image if WebGL/native view fails.

### 7.3 Consent & body data

Before capturing/entering body data: a dedicated screen — what is collected, why, retention (photos are transient — say so), a clear "Not now" path that leaves the app useful, and a revoke entry in Profile. API `403 CONSENT_REQUIRED` → route to this screen, then resume the original action. "Allow and continue" calls `PUT /users/me/consents/body-data` with `{ granted: true }` and only then continues to the body scan; "Not now" returns to the previous screen without a request; revoking in Profile sends `{ granted: false }` (existing measurements are kept, new body-data writes are blocked, and the avatar stays viewable and deletable: `GET`/`DELETE /avatar` are never consent-gated). Never pre-tick consent. Body data/photos/measurements **never** appear in vendor/portal UI.

### 7.4 Wardrobe

Grid of `GarmentCard`s (2 columns on phone, 12 gap), filter `Chip` row (category, season, colour as a neutral swatch dot + name — swatches are user data, the only saturated colour in chrome), add flow = camera/gallery → upload → `JobStatus` card appears at the top of the grid immediately (optimistic).

### 7.5 Vendor catalog (portal)

`Table` with a row `Menu` (Edit; Delete behind a confirm `Dialog`) and `Pagination`; adding and editing are pages (`/catalog/new`, `/catalog/[id]`, §13.1) sharing one form, with the photo beside the fields through a native file input (keyboard-operable; drag-drop is not built). Per-item `JobStatus` once `catalog:process` exists; size-chart upload with inline validation (not built). One-time API key shown once with a copy button and an unmissable "You won't see this again" notice.

### 7.6 Account deletion & destructive flows

Re-authentication step (matches `DELETE /users/me`), plain statement of the 30-day grace/purge, typed confirmation of the account email, `danger` button, then a confirmation screen that explains how to reactivate.

### 7.7 Placeholder data (decided 2026-10-22)

Some Figma screens show values the API does not provide yet. Until it does, mobile **shows a placeholder** so the screen matches the design, under these rules:

- Placeholders live in one `placeholders.ts` per feature as typed constants, each with a `// placeholder: <what is missing>` comment. They are never persisted, sent to the API, or logged.
- Use the real value whenever it exists; fall back to the placeholder only when it is absent. The match % on `OutfitCard` is `matchScore` (`outfit.ts`, nullable): real when present, **hidden (not faked) when `null`**. The Calendar "Planned" / "No outfit" badge derives from whether the event has a linked outfit.
- **Emptied 2027-01-02 (BL-074):** the weather line under "Today's outfit" (no weather source or location) and the Garment detail Fabric, Added and season rows (`GarmentResponse` has no `fabric`, `createdAt` or `season`) were **removed**, and both `placeholders.ts` files are gone. A field the API does not send is now left off the screen; `__tests__/unit/core/placeholder-ledger.test.ts` fails if a placeholder file or stand-in line comes back. Added returns when `GarmentResponse` gets `createdAt` (additive contract change).
- Appearance (theme override) is real, not a placeholder: persisted locally (MMKV per §10; `expo-secure-store` until MMKV is added).
- Every placeholder is listed in `PROGRESS.md` (section 2.6b, "Placeholder ledger"). **The ledger must be empty at the release candidate (2026-12-11): each item is wired to real data or removed.**

---

## 8. Voice & microcopy

Tone: **calm, specific, warm, brief** — the Web-Dilma copy is the reference ("meticulous precision and effortless grace"). Second person. Say what happened, why it matters, what to do next. No blame, no exclamation marks, no "Oops", no emojis, no jargon (say "photo", not "payload"; "couldn't save", not "request failed").

- **Errors:** map API `error.code` → friendly message in one place per app (`error-messages.ts`), never show `error.code`, stack, or HTTP status. Unknown code → "Something went wrong on our side. Please try again." plus retry.
- **Empty states:** invite, don't scold: "Your wardrobe is empty. Add your first piece to begin." + `Add garment`.
- **Numbers & dates:** locale-formatted via `@serendeva/utils`; measurements show unit; currency from `Decimal` strings via `Intl.NumberFormat` (never float math in UI).
- All strings live in the app's copy module (ready for i18n); no string concatenation for sentences with variables.
- Marketing claims must match shipped behaviour. If a feature is not live ("Style Calendar" is mobile-only today), the badge says so ("APP FEATURE", "MOBILE EXCLUSIVE").

---

## 9. Accessibility (non-negotiable, WCAG 2.2 AA)

- Contrast per §3.1 (including the champagne and `onInverseMuted` substitutions); focus always visible (never `outline: none` without replacement); focus order = visual order.
- Touch/click targets ≥ 44 × 44 (min 24 × 24 with spacing for dense desktop controls per WCAG 2.5.8, prefer 36+).
- Semantic HTML first (`button`, `nav`, `main`, `table`, headings in order); ARIA only to fill gaps. RN: `accessibilityRole`, `accessibilityLabel`, `accessibilityState`, grouped content.
- Forms: programmatic labels, errors announced (`aria-live` / `accessibilityLiveRegion`), required marked in text.
- Motion: reduced-motion respected (§3.3); no flashing > 3 Hz. Blur is decoration — never put essential text where the blur fallback would lose contrast.
- Dynamic type / 200 % zoom / 320 px reflow without loss.
- Screen-reader parity for images (alt), 3D stage (text summary of the outfit), charts (table alternative), toasts (polite live region).
- Test with: keyboard only (web), VoiceOver/TalkBack spot check on key flows, axe in Playwright, `eslint-plugin-jsx-a11y` (web), `eslint-plugin-react-native-a11y` (mobile).

---

## 10. Implementation rules (how code must be written)

**Web (`apps/web`)**

- CSS Modules + CSS variables from the token file (per `TECH_STACK.md`). No Tailwind (the Figma-to-code output is Tailwind — **translate it**, don't install it), no CSS-in-JS, no inline `style` for visual values (only truly dynamic ones).
- Stylelint blocks raw colours, `px` spacing outside tokens, and `!important`. Class names `camelCase` in modules.
- Theme via `data-theme="light|dark"` on `<html>`, defaulting to `prefers-color-scheme`, user override in a cookie (no flash: set before paint in `layout.tsx`).
- Complex accessible widgets (Dialog, Menu, Select, Tabs, Tooltip, Popover, Toast) use **Radix UI primitives** styled with our tokens. Plain controls are native elements.
- Server Components by default; `'use client'` only for interactivity. Fonts via `next/font`. Images via `next/image`.
- Data tables: TanStack Table; charts: Recharts; forms: React Hook Form + Zod from `@serendeva/types`.

**Mobile (`apps/mobile`)**

- `StyleSheet.create` with imported tokens; no inline literal colours/sizes. Components stay in `design-system/` (presentational, zero business logic); features compose them.
- Theme via `ThemeProvider` (`preference`: `light` | `dark` | `system`, following `useColorScheme`; the person's override is stored with `secureStorage` until MMKV is approved) + `useTheme()` returning `{ colours, isDark }`. Styles that use colours are written with `makeStyles(colours => StyleSheet.create({...}))` and read with the hook it returns, so they follow the theme. There is no static `colours` export: use `useTheme()` or `makeStyles`. `userInterfaceStyle` is `automatic` in `app.config.ts` (a generated `ios/` or `android/` folder needs a prebuild to pick that up); without it the OS reports light and dark never shows.
- `expo-image`, `FlashList`, `react-native-reanimated` (with reduced-motion checks), `react-native-safe-area-context`.

**Shared**

- Tokens only from `@serendeva/ui` (once built). Types only from `@serendeva/types`. No cross-app imports.
- Lint rules fail the build on raw colour literals in feature code.
- A CI script computes contrast for every `text/bg`, `accentText/bg`, `onInverseMuted/inverse` and `borderStrong/surface` pair in the token file and fails below the floors in §3.1.
- Adding a component = kit file + test + gallery entry + (if a new token) token PR first.

---

## 11. Definition of Done for any UI change

- [ ] Uses tokens and kit components only; no raw colours/spacing/fonts
- [ ] Matches Web-Dilma (Figma `248:147`) for the shared patterns: 20 px radius, level-1 shadow, Playfair headings, `label` buttons
- [ ] Light **and** dark checked (screenshots in PR)
- [ ] Loading, empty, error, offline, disabled states exist
- [ ] Async work uses `JobStatus`; no blocking spinner
- [ ] Keyboard (web) / screen-reader labels (mobile) verified; axe clean; contrast OK (use `accentText`, not `accent`, for light-surface text)
- [ ] 320 px / small-phone and large-text layouts hold
- [ ] Copy follows §8; errors mapped, no codes shown
- [ ] One primary action; champagne budget respected
- [ ] No body data / secrets in UI, logs or analytics events
- [ ] Unit test (+ Playwright for portal flows); `pnpm lint && pnpm typecheck && pnpm test` green
- [ ] `PROGRESS.md` ticked + Changelog line; this doc updated if a rule or token changed

---

## 12. Governance

- This file + the token files are the only places design decisions live. A design change is a PR that edits both and says why; no silent drift in feature code.
- The Figma frame Web-Dilma is the visual reference; if Figma and this doc disagree, fix whichever is wrong in the same PR (Figma wins for look, this doc wins for accessibility substitutions).
- Deviations need a one-line `// design-exception: <reason>` comment and a mention in the PR.
- Reviewers (human or AI) check §11 on every UI PR; AI agents must read §0 before starting.

---

## 13. Screen inventory — every screen in Atelier

Each screen is the existing/planned screen from `PROGRESS.md`, drawn with the rules above. "Kit" lists the components it is made of; all screens also need the §0.6 states. Mobile frames in Figma (`Atelier / Mobile / Light`, page Séréndeva v2) are the visual reference for ten screens: Login, Wardrobe, Add garment, Garment detail, Body data consent, Avatar try-on, Outfits, Calendar, Profile and Avatar ready (body-scan result). They already use Playfair, ivory and black. Checked against the canvas 2026-10-22: buttons are instances of the kit `Button` (44 px tall, 20 px radius, which only looks pill-like), inputs are 48 px tall with 12 px radius and a `borderStrong` stroke, and the tab is labelled "Avatar" (§4.1); all match this doc. There is no dark variant of the mobile frames yet; dark follows from the tokens (§3.1).

### 13.1 Web (`apps/web`)

> Audience (2026-11-14): `/` is marketing; the other routes are the vendor portal, for vendors only. `/dashboard` still reads the signed-in user's own wardrobe and avatar (built before the `vendor` module); that is interim and must move to vendor data. `/catalog` reads the vendor's own catalog (BL-142, 2026-12-29); `/analytics` reads the vendor's own aggregates (BL-143, 2026-12-29).

| Route | Layout | Kit |
|---|---|---|
| `/` Landing | §4.3, section by section | `SiteNav`, `Button`, `Eyebrow`, `GlassCard`, `BentoCard`, `CtaBand`, `SiteFooter` |
| `/login`, `/register` | Two columns. Left: `inverse` panel, wordmark top, `display`-size "Welcome back." + `onInverseMuted` line bottom. Right: `bg`, centred `Card` (max 28rem, 20 px, level 1): `title2` heading, `textSecondary` line, `FormField`s (stacked, 16 gap), one black full-width `Button`, inline `ErrorState`/success note, switch link in `accentText` (underline on hover). Stacks on phones with the panel shortened to 12rem | `Card`, `FormField`, `Input`, `Button` |
| `/dashboard` | Page header `title1` "Dashboard" + one-liner + black "Open catalog". Row of three `Stat` cards (Garments, Ready items, Avatar status) with `metric` numbers. Below: `Table` of recent garments (2/3) + `Card` "Categories" list (1/3) | `Stat`, `Table`, `Badge`, `Card` |
| `/catalog` | Header with one-liner and black "Add item", `Table` "Your items, newest first" (photo 4:5, name → item page, category, price, stock `Badge`, status `Badge`, row `Menu`: Edit, Delete with a confirm `Dialog` and a `Toast`), `Pagination` with the page in the URL. Category filter `Chip`s and the `JobStatus` of `catalog:process` come later (the API filter exists; the job does not) | `Table`, `Badge`, `Menu`, `Dialog`, `Toast`, `Pagination` |
| `/catalog/new` | Back link, `title1` "Add an item", two columns: photo preview on `surfaceMuted` (4:5, 20 px) above the file field / the fields (`Input`, `Select`, `TextArea`, `Checkbox`), error summary above them for more than three problems, Cancel + "Add item" | `Input`, `Select`, `TextArea`, `Checkbox`, `FormErrorSummary` |
| `/catalog/[id]` | Back link, `title1` item name with "Delete item" (`danger`, confirm `Dialog`), then the same form filled from the item (a save replaces every field); a 409 offers "Reload item" | as `/catalog/new`, `Dialog` |
| `/analytics` | Page header `title1` "Analytics" + one-liner. One UTC month (`?period=YYYY-MM`; the current month when absent, invalid, in the future or before January 2026): `title2` month heading with `secondary` "Previous month" / "Next month" links, each a disabled button where there is no month that way (focus moves to the heading after a step), a `PrivacyNote` on the 20-shopper rule, a `Card` "Totals" (`heading`) with three `Stat`s (Impressions, Clicks, Click-through rate to 2 decimals), then two `Table`s side by side (one column under 960 px), in the API's order: categories (impressions, clicks) and sizes recommended on the vendor's items (whole-percent share), the visible rows first and the withheld ones after them, as the privacy note says. A suppressed bucket or total is `SuppressedValue` (§5.3). Loading: busy tables and skeleton stats with "Loading the month"; a month with nothing: `EmptyState` naming it; a non-vendor account (403) or a vendor role with no vendor (404): words, no retry; other errors: `ErrorState` + "Try again". No charts yet (Recharts is not installed): the tables are the figures | `Stat`, `Table`, `SuppressedValue`, `PrivacyNote`, `EmptyState`, `ErrorState`, `ButtonLink` |
| `/api-keys` | Placeholder today (`EmptyState`). Target: key `Table`; one-time reveal `Dialog` with copy button and "You won't see this again" | `Table`, `Dialog` |
| `/settings` | Placeholder today (`EmptyState`). Target: sectioned `Card`s (Account, Brand, Danger zone) | `Card`, `Switch` |

### 13.2 Mobile (`apps/mobile`)

| Screen | Layout | Kit |
|---|---|---|
| Boot / splash | `bg`, wordmark centred (hanger icon for the OS splash) | — |
| Login, Register | `bg`; wordmark at top; `title1` "Welcome back." + `textSecondary` line; stacked `Input`s; full-width black `Button`; link row in `accentText`; Google sign-in as `secondary` `Button` | `Input`, `Button` |
| **Wardrobe** | `ScreenHeader` ("Wardrobe", "42 pieces"; "N found" while a search or style/season filter is on) with a chart-column icon action ("Wardrobe insights", 44 pt) that opens Insights, `SearchField` ("Search your wardrobe", 60 characters; the request follows a 300 ms pause in typing, a cleared box applies at once), horizontal `Chip` rail (All, Tops, Bottoms, Outerwear, Dresses…; the counts are hidden while a search or filter is on, because they count the whole wardrobe), a toolbar row of `Chip`s (Favourites, **Sort** showing the current order, **Filter** showing how many choices are on; both open a `BottomSheet`) and the grid/list toggle, `JobStatus` rows for items being processed, 2-col `GarmentCard` grid, sticky black "Add garment" footer above the tab bar. **Sort sheet:** one choice, ticked on the current (Newest added, Oldest first, Most worn, Least worn, Recently worn, Not worn for longest, Name A to Z, Name Z to A); picking closes it. **Filter sheet:** Style and Season (single choice each; tap the chosen one again to clear; the note "Season filters work on the season you set; it isn’t shown on items yet." stays until the API returns `season`), primary "Show results" (closes; choices apply as they are made) and ghost "Clear filters". Typing or re-ordering keeps the rows on screen (dimmed, `busy`) instead of showing the skeleton; a failed new request shows the load error (never the rows of another list); a failed refresh of the same list keeps its rows with "Couldn’t refresh. Showing earlier results." and a ghost "Try again"; the subtitle reads "Searching…" while a narrowed list's count is on its way. No matches: "No matches for “term”" / "Try another word, or clear the search." + "Clear search"; or "Nothing matches these filters" + "Clear filters" (the Add garment footer is hidden there: one primary per screen). **Deviation from §6:** the search, sort and filters are kept in the screen's state, not in navigation params (a tab has none; it stays mounted, so they survive switching tabs, not an app restart) | `ScreenHeader`, `SearchField`, `Chip`, `BottomSheet`, `JobStatus`, `GarmentCard`, `Button`, `EmptyState` |
| **Add garment** | Back + `title2`; dashed-border (`borderStrong`) capture `Card` with camera icon disc, "Lay it flat on a plain surface" (`heading`) and tip; black "Take photo", `secondary` "Choose from gallery"; "Adding now" `label` heading + `JobStatus` rows; `Toast` on completion | `Card`, `Button`, `JobStatus`, `Toast` |
| Garment detail | Full-bleed image on `surfaceMuted` (4:5), `title2` name, `Badge`s (category, season), attribute list in a `Card`, `secondary` "Edit", `ghost` `danger` "Delete garment" | `Card`, `Badge`, `Button` |
| **Edit item** | Pushed over the tabs from Garment detail: `ScreenHeader` "Edit item" with back; `Input` "Item name", "Category" and "Style" `Chip`s, one primary "Save changes" (disabled until something differs). Leaving with edits not saved (Back, Android back, a swipe) asks "Discard your changes?" / "What you changed won’t be saved." (`Alert`: "Keep editing" cancel, "Discard" destructive); never when nothing differs, after a save, or once a save found the item gone | `Input`, `Chip`, `Button`, `Skeleton`, `EmptyState` |
| **Insights** | Pushed over the tabs from the Wardrobe header: `ScreenHeader` "Insights" / "How you use your wardrobe" with back. A row of three `Stat` tiles (Pieces, Favourites, Worn in 30 days with "of N" ready); "Not worn lately" (`label` heading, the 30-day and never-worn counts as plain lines, a sideways shelf of up to 10 forgotten pieces: 4:5 image on `surfaceMuted`, name, "Never worn" / "Last worn 12 Oct", each opens the piece; hidden when nothing is forgotten); "Most worn" (the same shelf, up to 5, "Worn N times"; with no wears, "Nothing worn yet. Mark an outfit as worn and it will appear here."); "By category" and "By style" as ranked lists (name left, count right, a `text` bar on `surfaceMuted` as long as its share of the largest; no chart library and no colour: more than five buckets, and the numbers are the text alternative, each row one element "Tops, 5 pieces"; `UNCATEGORIZED` is "Not sorted yet", `UNSTYLED` "No style yet"); a `caption` footnote when some pieces are still being prepared or failed and so are not counted. Skeleton in the page's shape ("Loading your insights"); error + "Try again"; no pieces: "Nothing to show yet" + "Add garment"; none ready yet: "Your pieces are still being prepared" (not a page of zeros); "Showing what we last saw." when a refresh fails; pull to refresh (also on the empty, still-preparing and error screens); no polling (the route is throttled), it refreshes when reopened after any wardrobe change | `ScreenHeader`, `Stat`, `Skeleton`, `EmptyState`, `Button` |
| **Body-data consent** | `Eyebrow` "Your avatar", `title1` "Before we build your avatar", body paragraph, three icon rows (camera / trash / shield, 40 px `surfaceMuted` disc, `heading` + `bodySmall`), `PrivacyNote`, sticky black "Allow and continue", `ghost` "Not now", `caption` revoke note | `PrivacyNote`, `Button` |
| Body-scan intro / camera / result | Intro: step list in a `Card` + black "Start". Camera: full-bleed preview, `glass` guide card with the pose instruction, shutter in the footer. Result: avatar on the `surfaceMuted` stage, measurements `Card` (private — never leaves the device/account), black "Looks right" / `ghost` "Retake" | `Card`, `GlassCard`, `Button`, `JobStatus` |
| **Avatar / Try-on** | Header "Today's outfit" (the weather line is dropped until a weather source exists, §7.7) + refresh `IconButton`; avatar stage (3:4, `surfaceMuted`, 20 px) with status `Badge` top-left; below, a `Card` with piece thumbnails (64 × 80, 12 px radius) and the champagne "Try on" CTA (§7.2) | `Card`, `Badge`, `Button` (champagne variant) |
| Outfits | Header + occasion `Chip` rail; `OutfitCard` list (2×2 piece collage on `surfaceMuted`, name, occasion, **match %** from `matchScore` in `metric`-small Playfair, hidden when null, §7.7), "Save outfit" `secondary`; empty state offers "Add three pieces to get suggestions" | `OutfitCard`, `Chip`, `EmptyState` |
| Calendar | Month strip, day list of event `Card`s (20 px, hairline) with an outfit slot: "No outfit planned yet" + `secondary` sm "Plan outfit", or the planned outfit (preview, name, `Badge` "Planned", a "For Saturday 8 November" caption when it is for another day of the event) with `ghost` sm "Change" and "Remove" (no confirmation: it is reversible and the outfit is kept). The per-card button is `secondary`, not black, because a black button on every card breaks one primary per screen (§2.2). **Outfit for this day** (BL-132): on a day with no events (or one planned before an event was added) a `Card` "Outfit for this day" with the day's name and the same slot ("Plan outfit" / "Change" / "Remove", read as "… for this day"). The strip shows even with no events at all; the no-events screen scrolls, with pull to refresh and the "Couldn’t load your planned outfits" notice and its retry, like the day list. The empty-day line reads "No events on this day." | `Card`, `Badge`, `Button` |
| **Plan outfit** | Pushed over the tabs from a Calendar card: `ScreenHeader` "Plan outfit" with the event title; for an event over several days a "Which day?" `Chip` row (default: the day being looked at); the saved outfits as selectable rows (up to three piece thumbnails, name, occasion, `Badge` "Matches this event" / "Planned now"; chosen = 2 px `primary` border plus a tick, `radio` role); footer with one primary "Plan outfit" ("Change outfit" when replacing), never disabled (pressing it with nothing chosen says "Choose an outfit first."). **Suggested for this event** (N7) above "Your saved outfits": a `secondary` "Suggest outfits for this event" (nothing is asked before it is pressed), then a skeleton row, `JobStatus` "Suggestions for this event" with "Check again" while the run is made (checking only reads the run's job, it never asks again), `JobStatus` failed "Couldn’t choose outfits this time. Trying again counts as one of today’s suggestions." with "Try again" when the run fails (only that press starts another), and the suggestions as the same rows with their reason as a `bodySmall` line under each (a kept one is listed once). A plain line for 409 (with "Try again"), 429 and a deleted event (no retry), and for an empty set; when the event has a place, "Uses the forecast for the event’s place when there is one. Weather data from MET Norway." (MET Norway's licence asks for the credit). Suggestions asked for earlier are shown again on coming back (while cached). No saved outfits: a plain "No saved outfits yet" line with a `secondary` sm "Build a look" (Avatar tab) under the suggestions, which can still be planned (not an `EmptyState`, whose black button would make a second primary beside the footer's); skeleton rows; error + "Try again" | `ScreenHeader`, `Chip`, `Badge`, `Button`, `JobStatus`, `EmptyState`, `Skeleton` |
| **Outfit for this day** | Pushed from the day's card: `ScreenHeader` "Outfit for this day" with the day ("Thursday 24 December"); the same selectable rows and footer as Plan outfit. For today only, "Today’s suggestions" above "Your saved outfits" (a kept one is listed once): skeleton row, `JobStatus` "Today’s looks" with "Check again" while they are made, the error with "Try again" (the kept outfits still work), nothing when there are none. Another day asks for no suggestions (asking can start a run, which counts against the day's limit) and shows "No saved outfits yet" + "Build a look" when nothing is kept. A day planned on another phone meanwhile: "Another outfit is already planned for this day. Use Change to swap it.", and the button becomes "Change outfit" | `ScreenHeader`, `JobStatus`, `Badge`, `Button`, `EmptyState`, `Skeleton` |
| Profile | Avatar + name (`title2`), `Stat` row (garments, outfits, wears), grouped setting rows in a `Card` (Account, Body data & consent, Appearance → theme override, Notifications), `danger` "Delete account" at the bottom (§7.6) | `Stat`, `Card`, `Switch`, `SegmentedControl` |
| **Style preferences** | Pushed over the tabs from a Profile row (value: "Casual, Smart casual +1" / "Not set"); intro line, "Styles you like" `Chip`s, "Colours to avoid" swatch grid (§3.4), black "Save" (never disabled for invalid; unchanged closes). A save that changes anything makes the Outfits tab ask for new suggestions | `Chip`, `Button`, `Skeleton`, `EmptyState` |
| **Onboarding (first run)** | Opened once per account on a phone for a signed-in person with no garments and no avatar, never over a screen already opened (a tapped push, a link). Five steps (Welcome, Your style, Add your first piece, Make your avatar, You’re all set), a 5-bar progress indicator, back, and "Skip for now" on all but the last. Leaving it any way marks the account as welcomed; closing the app part-way does not | `ScreenHeader`, `Button`, `PrivacyNote` |
| Tab bar | §4.1 | — |
