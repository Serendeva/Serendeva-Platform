# Web kit: Dialog, Menu, Tabs, Toast, Table, form error summary

Backlog: BL-128 (#218) and BL-129 (#219). Approved 2026-11-29.

## Intent

Finish the portal kit pieces left after BL-083 so vendor screens can be built from them.
Done when the pieces are in `apps/web/src/components/ui/` with tests and `/design` gallery entries.

## Goals

- BL-128: `Dialog` (focus trap, Escape), `Menu` and `Tabs` (arrow keys).
- BL-129: `Toast` (polite live region), `Table` (header, sort, empty and error rows),
  form-level error summary.
- Rules in `AGENTS/DESIGN_SYSTEM.md` §3, §5, §9, §10: tokens only, both themes, closed variant
  unions, no `className` or `style` escapes.

## Non-goals

- No screen uses the new pieces yet.
- No server pagination, row selection or density prop on `Table`.
- No Playwright or axe (BL-084 waits for approval under BL-125).
- No DOM test environment (jsdom, Testing Library): not approved.

## Approaches

1. **Radix primitives for the complex widgets, plain React for the rest** (picked). §10 requires
   Radix for Dialog, Menu, Tabs and Toast, and it is pre-approved.
2. Hand-written focus trap and roving focus: no dependency, but breaks §10 and is easy to get wrong.
3. `Table` on TanStack Table, as §10 names for data tables: not approved, and one-column sorting
   does not need it. It can replace the internals later without changing the screens' data.

## Testing

Vitest runs without a DOM, so unit tests check server-rendered markup and pure logic (sorting).
Keyboard behaviour, focus and announcements are checked by hand in a real browser on `/design`.
