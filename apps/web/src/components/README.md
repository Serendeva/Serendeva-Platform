# Web components

- `ui/` — the Atelier kit (`AGENTS/DESIGN_SYSTEM.md` §5): `Button` / `ButtonLink`, `Card`, `Badge`, `StatusBadge`, `Eyebrow`, `Wordmark`, `Skeleton`, `EmptyState`, `ErrorState`, `Stat`, `Table`. The W1 additions (`Button` loading, `Skeleton`, `EmptyState`, `ErrorState`, `Stat`, `StatusBadge`, `Table`) have markup tests in `ui/__tests__/`; `Card`, `Badge`, `Eyebrow` and `Wordmark` do not yet. Styles are CSS Modules that use tokens from `app/globals.css` only.
- `dashboard/` — portal views. Each query component is a thin hook wrapper around a `*View` that takes plain query results, so every state (loading, offline, error, empty, ready, stale) is tested without a browser.
- `auth/`, `landing/` — form and marketing sections.

Not built yet (W2): `FormField` / `Input`, `Chip`, `Pagination`, `Dialog` and `Menu` (Radix), `JobStatus`, the dev-only `/design` gallery. Cross-platform primitives shared with mobile belong in `@serendeva/ui`.
