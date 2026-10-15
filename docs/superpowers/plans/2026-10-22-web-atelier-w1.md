# Web Atelier restyle, PR W1: make the restyle real, kit for existing pages, state coverage

Branch `feature/SEV-0-web-atelier-w1` off `docs/SEV-0-frontend-design-system` (which holds the web restyle `4a851c8`; it is **not** on `develop`, so branching off `develop` would drag the docs and mobile commits in and break the 2000-line cap). PR targets `develop` after the docs branch merges. Part of `2026-10-22-frontend-redesign.md` Phases 3 and 4 (web).

Rules: `AGENTS/DESIGN_SYSTEM.md` §0, §3, §4.2, §4.3, §5, §7.5, §8, §9, §10, §11, §13.1; `CODE_STANDARDS.md`; `TECH_STACK.md` (CSS Modules, no Tailwind). Visual reference: Figma Web-Dilma `248:147` (not openable by the implementer; §4.3 and §13.1 are its written form). Tokens only (`var(--…)` from `globals.css`), kit only, kebab-case files, `readonly` props, explicit return types, closed-union variants. No browser is available: anything visual is "unverified" in the PR, not claimed.

## Baseline (2026-10-22, this checkout)

| Check | Result | How known |
|---|---|---|
| `pnpm --filter @serendeva/web typecheck` | clean | run |
| `pnpm --filter @serendeva/web lint` | clean (no `jsx-a11y` in `@serendeva/config/eslint/next.js`, so a11y is not linted) | run |
| `npx vitest run` | 1 file / 1 test green (`src/lib/auth.spec.ts`); no `vitest.config`, node env | run |
| `test/routes.e2e.mjs` | **`/` fails** (7/8 pass). Expects `Your Wardrobe, Refined.`; `4a851c8` changed the hero `<h1>` to `Your Wardrobe,<br />Refined.`, so the HTML has no contiguous match, and the `<title>` (`… Your Wardrobe, Refined`) has no period. The other 7 strings appear verbatim | source + dev-compiled `.next/server/app/page.js` (`"Your Wardrobe,"`, a `br` element, `"Refined."`); server not run |
| `next build` | **never completed here** (`.next` holds dev artifacts only, no `BUILD_ID`). Plausible: Server/Client split correct (every hook user has `'use client'`; landing/auth/placeholder pages are server components; `params: Promise` matches Next 15.5.20), CSS module classes exist, no dead imports. Risks: `next/font/google` downloads Playfair + Inter **at build** (fails without Google Fonts access, same failure mode as the registry outage); `transpilePackages` lists `@serendeva/ui`, which web does not depend on (harmless unless imported) | inferred |

Defects found by reading (fixed in W1): `avatar.isError` shows "NOT CREATED" for **any** error, not only `AVATAR_NOT_FOUND`; "Ready items" counts READY among the 5 latest garments and "Garments" falls back to that page length; raw enum statuses (`READY`) shown; API `message` shown raw; offline queries sit in "Loading…" forever (React Query v5 `networkMode: 'online'` pauses them: `fetchStatus: 'paused'`, status `pending`); default retry 3 also on 4xx delays every error state; a `fetch` `TypeError` or `res.json()` `SyntaxError` (HTML 502) is not an `ApiClientError`; dashboard/catalog/detail have no `<main>` while placeholders render their own; nav lacks API keys and `aria-current`.

## Scope

**In W1 (~1800 lines est.):** baseline green; `lucide-react` replaces `icons.tsx`; `error-messages.ts` + retry/offline policy + status labels; kit `Skeleton`, `EmptyState`, `ErrorState`, `Stat`, `StatusBadge`, `Table` (presentational), `Button loading`; loading/empty/error/offline/stale states for dashboard, catalog, catalog detail; placeholders as `EmptyState`; a11y and true-copy fixes on landing, auth and shell; auth errors mapped (form markup unchanged). **No new devDependencies:** tests are pure `lib` tests plus `react-dom/server` `renderToStaticMarkup` markup tests in the node env.

**W2 (one line each):** `FormField` + `Input` + auth on React Hook Form + Zod: cut for budget, and its behaviour tests (validate on blur, focus first invalid) need jsdom + testing-library (owner question below) · `/design` gallery (dev-only via `pageExtensions` keyed on `PHASE_DEVELOPMENT_SERVER`): best done once over the finished W1 kit · Theme cookie + Settings "Appearance": CSS already follows the OS with no JS, so there is no flash today; a cookie only matters with a toggle, and server-reading it in `layout.tsx` makes every route (landing too) dynamic, a trade-off worth its own review · Radix (`Dialog`, `DropdownMenu`) + landing phone menu button (§4.3): no W1 page needs a dialog; the menu is the first consumer · TanStack Table sorting + `Chip` filters + URL state + `Pagination`: needs `packages/api-client` to return `meta` (`request()` drops it; `useGarments` returns a bare array); sticky table header belongs here too (a sticky `th` inside the `overflow-x` wrapper sticks to the wrapper, not the page) · `JobStatus`: Phase 5, needs a web WS client (`job:completed`/`job:failed`); W1 shows a status `Badge` · `PrivacyNote`: no portal use (body data never in vendor UI) · Toast, Recharts: no consumer yet · `jsx-a11y` + Stylelint: shared `@serendeva/config` change, Phase 1 owner.

## §13.1 gaps by page (fixed in W1 unless marked W2)

- **Landing** — hero `<br />` (the test failure) → one line, hero heading `max-inline-size: 32rem` (§4.3 "max 512 w") · nav/footer text links < 44 px tall → inline-flex `min-block-size: 2.75rem` · `:focus-visible` is `--color-text`, i.e. a black ring on the black CTA band → `outline-color: var(--color-on-inverse)` scoped to `.cta` (and the auth `.panel`) · glass card and nav lack an `@supports not (backdrop-filter: blur(1px))` solid fallback (§3.3) · `.bentoGrid` fixed `height: 37.5rem` clips at 200 % text → `min-height` · nav at 320 px: 32 px wordmark + Sign In + 48 px gutter ≈ 310 px > 272 px available → `Wordmark lg` 1.5rem below 400 px (inferred) · copy: bento "Style Score" promises a score that does not exist → "Wardrobe at a Glance" (body already true); glass "Gala Dinner / 98 % Fit Match" is illustrative → visually-hidden "Example suggestion:" prefix; "live" in the mirror copy is true for the app (WS gateway SEV-18) → keep · two black hero buttons stay (§4.3 is explicit) · phone menu button → W2.
- **`/login`, `/register`** — jargon ("same token flow used by the API", "receive a token pair", "inspect live … data") → §8 copy (login: "Sign in to your wardrobe, avatar and outfit suggestions.", as on mobile; register: "Create an account to start your digital wardrobe.") · raw API message → `getErrorMessage` · "All fields are required." line (§9) · phone panel 16rem → 12rem · focus ring on the black panel · "Working…" → `Button loading` · field-level errors → W2 (RHF).
- **Portal shell** — layout owns `<main id="main">` + skip link; pages drop their own `<main>` · nav adds "API keys"; active link `aria-current="page"` (small client `portal-nav.tsx`, `usePathname`) · 5.5rem sticky topbar + wrapped nav eats the viewport at 200 % zoom → sticky only at `min-width: 768px` · nav links 44 px targets.
- **`/dashboard`** — `Stat` ×3 with skeletons (not `'...'`) · "Garments" from `stats.totalCount` only · "Ready items" → caption "among your 5 latest" (no API count; follow-up for the API owner: `byStatus` on `GET /wardrobe/stats`) · avatar: `AVATAR_NOT_FOUND` → "Not created", other errors → in-card `ErrorState` · card titles `<h2>` styled as `label` · tables via `Table` · header copy loses "auth-protected … endpoints"; error loses "Check that the API is running".
- **`/catalog`** — `Table` with caption "Your 20 most recent pieces", name cell links to detail, `StatusBadge`, skeleton rows, `EmptyState` ("Your catalog is empty. Pieces you add in the app appear here.", no action until web upload exists, §7.5), `ErrorState` + retry; chips/pagination W2.
- **`/catalog/[id]`** — "Back to catalog" link rendered in the **server** `page.tsx`, outside the client component, so every state (and SSR, where React Query renders the loading state) has it · `title1` name, `StatusBadge`, two columns: 4:5 image on `surfaceMuted` (`next/image` `unoptimized` + `fill`, since URLs are signed and expire in 1 h; alt = garment name or "Garment photo") / details `Card` (category, style, favourite, worn count) · `GARMENT_NOT_FOUND` → `EmptyState` "We can't find this piece."
- **`/analytics`, `/api-keys`, `/settings`** — `EmptyState` in a `Card`, copy from §13.1 ("Analytics arrive with the brand tools", etc.); drop "Phase 2", "placeholder backend"; add explicit return types.

## Tasks (in order; one commit per task unless noted; `git add` explicit paths only)

**Task 1: baseline green + test config (~60).** `hero-section.tsx` drops `<br />`; `landing.module.css` hero heading max width. Create `vitest.config.ts`: `resolve.alias` `@` → `src`, `esbuild: { jsx: 'automatic' }` (tsconfig has `jsx: preserve`), `include: ['src/**/*.spec.{ts,tsx}']`, node env. Prove it with `src/components/ui/__tests__/button.spec.tsx` (`renderToStaticMarkup(<Button>Add garment</Button>)` contains `type="button"`). **Check:** log what `styles.badgeSuccess` resolves to under Vitest; if empty/undefined, set `css: { modules: { classNameStrategy: 'non-scoped' } }` or assert on text/aria only, never on tone classes that may all be `''`. Commits: `fix(web): render the hero heading on one line so the landing route test passes`, `test(web): vitest config for tsx and the path alias`.

**Task 2: lucide-react (~70).** `pnpm --filter @serendeva/web add lucide-react`. `Sparkles`, `ChartColumn`, `Calendar` (`strokeWidth={1.5}`, size 22–24, `aria-hidden`) replace the hand-rolled glyphs; delete `src/components/ui/icons.tsx`; update the §3.3 "until Lucide is installed" sentence in `AGENTS/DESIGN_SYSTEM.md`. Commit `refactor(web): use lucide-react icons`.

**Task 3: errors, retry, view state, labels (~360, node tests).** `src/lib/error-messages.ts`: `getErrorKind(error, ctx?: { paused: boolean; online: boolean })` → `'offline' | 'unreachable' | 'unauthorized' | 'notFound' | 'server' | 'client'` and `getErrorMessage(error, ctx?)`. Offline **only** when the query is paused or `navigator.onLine === false`; an online fetch `TypeError` is "We can't reach Séréndeva right now. Please try again." (a `TypeError` can also be a bug, so never claim offline from the type alone). Map `AUTH_INVALID_CREDENTIALS`, `UNAUTHORIZED`, `AUTH_TOKEN_EXPIRED`, `USER_EMAIL_EXISTS`, `VALIDATION_ERROR`, `GARMENT_NOT_FOUND`, `AVATAR_NOT_FOUND`, `RATE_LIMITED` and `RATE_LIMIT_EXCEEDED` (API and doc differ), `INTERNAL_ERROR`; `SyntaxError`/unknown → "Something went wrong on our side. Please try again." Never return `code`, status or stack. `src/lib/query-policy.ts`: `shouldRetry(failureCount, error)` (none for `ApiClientError` status < 500, max 1 otherwise) wired into `providers.tsx` `defaultOptions.queries.retry`. `src/lib/view-state.ts`: `viewState(query)` → `'loading' | 'offline' | 'error' | 'empty' | 'ready'` plus `stale: boolean`; data present + paused/errored refetch = `ready` with `stale` (§7.1 "Updating when you're back online"), never data replaced by an error. `src/lib/status-labels.ts`: garment/avatar status → `{ label, tone }` ("Ready"/success, "Processing", "Uploading"/neutral, "Failed"/danger, avatar "Not created"). `src/lib/avatar-status.ts`: `avatarStatusView(query)` (404 → "Not created", other error → error). Specs `src/lib/*.spec.ts` incl. "unknown code never leaks" and "TypeError while online is not offline". Commit `feat(web): friendly error messages, retry policy, view state and status labels`.

**Task 4: kit (~600).** In `src/components/ui/` (split styles into per-component `*.module.css` once `ui.module.css` passes ~250 lines): `skeleton.tsx` (`surfaceMuted`, shimmer only under `prefers-reduced-motion: no-preference`, `aria-hidden`; parent region gets `aria-busy`), `empty-state.tsx` (`title2` Playfair, one sentence, optional action), `error-state.tsx` (mapped message, `role="alert"`, "Try again" `secondary` calling `onRetry`; `unauthorized` shows a "Sign in" `ButtonLink` to `/login`), `stat.tsx` (`label` + tabular `metric` + optional caption; same-size skeleton while loading), `status-badge.tsx` (`Badge` tone + lucide icon + text, never colour alone), `table.tsx` (generic `Table<T>`: `caption`, `columns` with `align: 'start' | 'end'`, `rows`, `getRowKey`; wrapper `role="region"` + `tabIndex={0}` + `aria-label`, `overflow-x: auto`, hairline rows, hover `surfaceMuted`, right-aligned tabular numbers; one `TableSkeleton` of equal row height; no sticky header in W1), `button.tsx` gains `loading` (keeps width, `aria-busy`, blocks clicks) and `(pointer: coarse)` lifts `sm` to 44 px. Markup specs in `__tests__/*.spec.tsx` (roles, aria, captions, no raw code text). Commits: `feat(web): skeleton, empty, error and stat kit`, `feat(web): status badge and table kit`.

**Task 5: auth errors and copy (~120).** `auth-form.tsx` uses `getErrorMessage`, `Button loading`, the required-fields line; page copy per gaps; `auth.module.css` panel 12rem on phones + panel focus colour. Commit `fix(web): mapped auth errors and plain-language auth copy`.

**Task 6: shell + landing a11y/copy (~180).** `(dashboard)/layout.tsx` (`<main id="main">`, skip link), new `src/components/dashboard/portal-nav.tsx` (`'use client'`, `aria-current`), `dashboard.module.css` (sticky ≥ 768 px, 44 px links, table rules moved to kit), landing CSS/copy items above, `globals.css` (skip link, inverse focus helper). Commit `fix(web): landmarks, focus, touch targets and true copy on landing and shell`.

**Task 7: portal states (~380).** Rewrite `dashboard-overview.tsx`, `catalog-list.tsx`, `catalog-detail.tsx` on the kit + `viewState`/`avatarStatusView`; back link moves into `catalog/[id]/page.tsx`; placeholders → `EmptyState`; `(dashboard)/*/page.tsx` drop their `<main>`, add return types. Extend `test/routes.e2e.mjs` with `['/catalog/example-id', 'Back to catalog']` and keep the 8 existing strings unchanged. Commit `feat(web): loading, empty, error and offline states for dashboard and catalog`.

**Task 8: docs (~40).** `PROGRESS.md` 2.6b Phase 3/4 notes + dated Changelog line (verified vs not); `src/components/README.md` (stale "pending design / Tamagui" text → kit list); `graphify update .`. Commit `docs(web): record Atelier W1 progress`.

Budget ≈ 1810 changed lines excluding lockfile. Re-measure with `git diff --stat <base>...` after Task 4; if it is over 1900, drop the landing copy/CSS part of Task 6 to W2 (redesign plan cut line 1).

## Verification (each task, repo root)

`pnpm --filter @serendeva/web typecheck && pnpm --filter @serendeva/web lint && (cd apps/web && npx vitest run)`; after Tasks 1, 6 and 7 also `pnpm --filter @serendeva/web test` (starts `next dev` for the route test; allow ~60 s). Once before the PR, attempt `pnpm --filter @serendeva/web build` with network; if fonts cannot download, report that as unverified, do not stub fonts. Not verifiable here: rendering, dark theme, 320 px / 200 % zoom, keyboard pass, axe; list them as unverified in the PR.

## Definition of Done

`DESIGN_SYSTEM.md` §11 for touched screens (light designed; dark by tokens, not visually checked), every W1 kit component with a test, no raw colours/px outside `globals.css` tokens, no `error.code`/status shown anywhere, route test 9/9, PR ≤ 2000 changed lines (lockfile excluded), Conventional Commits with the Co-Authored-By trailer, explicit `git add`, `PROGRESS.md` + Changelog, independent Opus review before merge.

## Edge cases

- **Auth redirects:** the token is in `localStorage`, so no middleware/server guard is possible, and a server redirect would break the route test (`/dashboard` would render login). 401/`AUTH_TOKEN_EXPIRED` → `ErrorState` with "Sign in"; a `?next=` return path waits for W2 (needs a same-origin sanitiser: `/`-prefixed, not `//` or `/\`). No web refresh flow exists, so a 15 min expiry lands here.
- **Empty catalog / zero stats:** `EmptyState`; `Stat` shows `0`, not a skeleton, once loaded.
- **API errors / offline:** paused query with no data → offline `ErrorState` + retry; with data → data + stale note; refetch on reconnect (React Query default); HTML 502 → generic server copy; 4xx not retried.
- **320 px / 200 % zoom:** tables scroll inside their focusable region, not the page; grids collapse at 860 px; bento uses `min-height`; wordmark steps down; topbar not sticky below 768 px.
- **SSR hydration:** no theme cookie in W1, so no server/client theme mismatch; query components render the same skeleton on server and first client render (no `window` reads in render).
- **CSP:** W1 adds no inline script. A future CSP (PROGRESS 2.7) must allow `img-src` for the R2 signed-URL host and `connect-src` for `NEXT_PUBLIC_API_URL`; `next/font` is self-hosted (`font-src 'self'`). The W2 theme work should stay script-free (server-read cookie) to avoid a nonce/hash.
- **Font loading failure:** at runtime the stacks in `--font-sans`/`--font-display` take over; at build time a download failure fails `next build` (risk 1).

## Risks

1. `next build` has never passed; the first real build may surface issues W1 cannot see (font download at build; optimisation of the 2 MB landing PNGs relies on the `sharp` that Next 15 bundles). Budget a fix-up commit.
2. Line budget is estimated (~1810); the fallback cut is the landing part of Task 6.
3. No browser: layout, dark theme and focus fixes are reasoned, not seen; the reviewer must not read "tests green" as "looks right".
4. Not fixed, owner awareness: web keeps the access token in `localStorage`, contradicting `SECURITY.md` §1 ("Memory (NOT localStorage)"); moving it needs a web refresh flow (cookie scoped to `/api/v1/auth`), a separate security PR.

## Owner decision (affects W2, not W1)

`jsdom`, `@testing-library/react@^16` and `@testing-library/user-event` (devDependencies only) are not on the pre-approved list. W2's React Hook Form auth needs them to test validate-on-blur, focus-first-invalid and preserved input. Zod's default messages from `@serendeva/types` ("String must contain at least 8 character(s)") must also be mapped to §8 copy via a `zodResolver` `errorMap`, with a test that raw Zod text never renders. If declined, W2 keeps markup-only tests and the form behaviour rests on review.

## Deferred from W1 to W2

Cut to keep the PR under the 2000-line cap (Task 6 shrank to the `<main id="main">` + skip link that Task 7 depends on; it shipped as `fix(web): main landmark and skip link in the portal shell`).

- `portal-nav.tsx` with `aria-current="page"` (client component using `usePathname`): nav semantics, not needed by any W1 state.
- "API keys" nav item: depends on the nav rewrite above.
- Topbar sticky only at >= 768 px: fixes the 200 % zoom viewport loss; CSS-only, no W1 dependency.
- Nav links 44 px targets: same nav rewrite.
- Landing nav/footer link targets >= 44 px: landing CSS, untested here.
- Focus ring colour on the black CTA band (`outline-color` on `.cta`): landing CSS.
- `@supports not (backdrop-filter)` solid fallback for glass card and nav: landing CSS.
- Bento grid `min-height` instead of fixed height (clips at 200 % text): landing CSS.
- Wordmark `lg` 1.5rem below 400 px (320 px nav fit): landing CSS, inferred not measured.
- Landing copy: bento "Style Score" -> "Wardrobe at a Glance"; "Example suggestion:" visually-hidden prefix on the glass card: copy change that needs a visual check.
- Skip link on the landing page and a shared inverse-focus helper in `globals.css`: only useful with the landing items above.
- Removal of the now-dead portal CSS (`.card`, `.tableCard`, `.metric*`, `.table*`, `.status`, `.empty`, `.error` in `dashboard.module.css`): the views use the kit, but deleting the rules was Task 6 scope; kept in W1 to limit churn.
