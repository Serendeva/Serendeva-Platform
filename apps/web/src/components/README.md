# Web components

- `ui/` — the Atelier kit (`AGENTS/DESIGN_SYSTEM.md` §5): `Button` / `ButtonLink`, `Card`, `Badge`, `StatusBadge`, `Eyebrow`, `Wordmark`, `Skeleton`, `EmptyState`, `ErrorState`, `Stat`, `Table`. Each has a markup test in `ui/__tests__/`. Styles are CSS Modules that use tokens from `app/globals.css` only.
- `dashboard/` — portal views. Each query component is a thin hook wrapper around a `*View` that takes plain query results, so every state (loading, offline, error, empty, ready, stale) is tested without a browser.
- `auth/`, `landing/` — form and marketing sections.

Not built yet (W2): `FormField` / `Input`, `Chip`, `Pagination`, `Dialog` and `Menu` (Radix), `JobStatus`, the dev-only `/design` gallery. Cross-platform primitives shared with mobile belong in `@serendeva/ui`.
