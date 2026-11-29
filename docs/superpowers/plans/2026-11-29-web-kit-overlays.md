# Web Kit Overlays and Data Pieces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add Dialog, Menu, Tabs (BL-128) and Toast, Table, form error summary (BL-129) to the web kit.

**Architecture:** Thin token-styled wrappers over Radix primitives for the complex widgets; plain React
for `Table` and the summary. Two stacked branches, one draft PR each: `feature/SEV-218-web-kit-dialog-menu-tabs`
off `develop`, then `feature/SEV-219-web-kit-toast-table-form` off the first.

**Tech Stack:** Next 15, React 19.2, CSS Modules, Radix (`react-dialog`, `react-dropdown-menu`,
`react-tabs`, `react-toast`), Vitest (`renderToStaticMarkup`, no DOM).

**Spec:** `docs/superpowers/specs/2026-11-29-web-kit-overlays-design.md`

## Global Constraints

- Only the four Radix packages are added. No other dependency.
- Tokens only; no raw colours, no `px` spacing, no `!important`. No `className`/`style` props on new pieces.
- `readonly` props, explicit `ReactElement` return types, no `any`, no `!`; booleans `is/has`, handlers `handle*`.
- Targets at least 44 px high. Both themes. 320 px reflow.
- Dialog: `--radius-xl`, scrim `--color-overlay`. Toast: 4 s, top, `--radius-lg`, polite, one action.
- Each PR under 2000 changed lines; stage explicit paths; Conventional Commits.

All paths below are under `apps/web/src/`.

## Review Focus

- Menu opened inside a Dialog renders above it, not behind (Task 1, browser check).
- Closing a Dialog by Escape or the close button returns focus to its trigger (Task 1, browser check).
- Tabs whose first item is disabled open on the first enabled item (Task 1 test).
- Table sorting with missing values keeps them last in both directions and never mutates `rows` (Task 2 test).
- `useToast` outside its provider fails with a message that names the provider (Task 2 test).

---

### Task 1: Dialog, Menu, Tabs (SEV-218)

**Files:**
- Create: `components/ui/dialog.tsx`, `menu.tsx`, `tabs.tsx`, `widgets.module.css`, `__tests__/widgets.spec.tsx`
- Create: `app/design/widgets-section.tsx`
- Modify: `components/ui/icons.tsx` (`CloseIcon`), `app/design/design-gallery.tsx`, `../package.json`, `pnpm-lock.yaml`, `PROGRESS.md`

**Interfaces (Produces):**
- `Dialog({ trigger: ReactElement, title: string, description?: string, children?: ReactNode, actions?: ReactNode, open?: boolean, onOpenChange?: (open: boolean) => void })`
- `Menu({ trigger: ReactElement, items: readonly MenuItem[] })`; `MenuItem { id, label, onSelect: () => void, isDisabled?, isDestructive? }`
- `Tabs({ label: string, items: readonly TabItem[], value?: string, defaultValue?: string, onValueChange?: (id: string) => void })`; `TabItem { id, label, content: ReactNode, isDisabled? }`

- [ ] Add the three Radix packages with `pnpm --filter @serendeva/web add`.
- [ ] Write failing tests:
  - Dialog closed: trigger has `aria-haspopup="dialog"`, `aria-expanded="false"`; title not in markup.
  - Menu closed: trigger has `aria-haspopup="menu"`, `aria-expanded="false"`; item labels not in markup.
  - Tabs: `role="tablist"` with `aria-label`; first tab `aria-selected="true"`; only its content in markup;
    `defaultValue` selects another; first item disabled selects the second; empty `items` renders `''`.
- [ ] Run `pnpm test:unit` in `apps/web`; expect failure on the missing modules.
- [ ] Implement. Dialog has an icon button labelled "Close". Menu uses `--z-dropdown`, raised to
  `--z-modal` while a dialog is open.
- [ ] Run the tests; expect pass.
- [ ] Add the gallery section (dialog with a danger action and a menu inside it, menu, tabs).
- [ ] Browser check on `/design`: focus trap, Escape, focus return, arrow keys, light, dark, 320 px.
- [ ] `pnpm lint`, `typecheck`, `test`; update `PROGRESS.md`; commit.

### Task 2: Toast, Table, form error summary (SEV-219)

**Files:**
- Create: `components/ui/table-sort.ts`, `table.tsx`, `toast.tsx`, `form-error-summary.tsx`, `data.module.css`,
  `__tests__/table-sort.spec.ts`, `__tests__/data.spec.tsx`
- Create: `app/design/data-section.tsx`
- Modify: `components/ui/icons.tsx` (arrows), `app/design/design-gallery.tsx`, `../package.json`, `pnpm-lock.yaml`, `PROGRESS.md`

**Interfaces (Produces):**
- `TableSort { columnId: string; direction: 'ascending' | 'descending' }`
- `nextSort(current: TableSort | undefined, columnId: string): TableSort`
- `sortRows<Row>(rows: readonly Row[], value: (row: Row) => string | number | null, direction): readonly Row[]`
- `TableColumn<Row> { id, header, cell: (row) => ReactNode, sortValue?: (row) => string | number | null, isNumeric? }`
- `Table<Row>({ caption, columns, rows, rowKey, defaultSort?, empty: { title, message }, error?: { message, onRetry? }, isLoading? })`
- `ToastProvider({ children })`; `useToast(): (toast: { title: string; action?: { label: string; onClick: () => void } }) => void`
- `FormErrorSummary({ errors: readonly { fieldId: string; message: string }[] })`

- [ ] Add `@radix-ui/react-toast`.
- [ ] Write failing tests:
  - `nextSort`: new column is ascending; same column flips both ways.
  - `sortRows`: numbers numerically; strings with `numeric: true` (`item 2` before `item 10`);
    `null` and `NaN` last in both directions; ties keep order; input unchanged.
  - Table: caption, `th scope="col"`; sorted column has `aria-sort`; default sort orders rows; only
    columns with `sortValue` have a button; numeric cells marked; state order error, loading, empty, rows;
    unknown `defaultSort.columnId` keeps order.
  - Summary: nothing for `[]`; `role="alert"`; one link per error with `href="#fieldId"`.
  - Toast: provider renders children and a labelled region; `useToast` outside it throws `/ToastProvider/`.
- [ ] Run the tests; expect failure.
- [ ] Implement. Toast root uses `type="background"` (Radix's polite mode). Summary links focus the field.
- [ ] Run the tests; expect pass.
- [ ] Add the gallery section; browser check sorting, toast announcement and dismissal, summary focus, themes, 320 px.
- [ ] `pnpm lint`, `typecheck`, `test`; update `PROGRESS.md`; commit.

### Task 3: Deliver

- [ ] Push both branches; open two draft PRs (218 into `develop`, 219 into the 218 branch), using the PR template.
- [ ] Leave issues open and board cards In progress.
