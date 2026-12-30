# @auction/staff-ui

The LAX staff design system: one set of tokens, one shell and one set of components for
**lax admin** (`apps/shop-admin`) and **Bid admin** (`apps/web/src/app/admin`). Each tool keeps its
own pages and permissions; they look and behave the same.

The rules both tools are audited against, and which of them the kit meets, are in the
[staff design standard](../../docs/design/staff-design-standard.md). When a change here meets or
breaks a rule, update that rule's **Kit** line in the same pull request.

## Why a separate package

`@auction/ui` serves customer surfaces (Bid, Shop, Art, Account) at a 44px, marketing-led scale.
Staff tools are dense, keyboard-first and used all day, so they need their own scale. Keeping the
staff layer here means that scale never leaks into customer pages, while every Radix-backed widget
(sheet, dialog, menu, popover, command, select, checkbox, radio, switch, tooltip, toast) is still
the shared primitive from `@auction/ui`, restyled. The kit owns only what was missing: the visual
atoms (button, field box, badge), the shell, the data table and the record-page building blocks.

## Using it

```css
/* app globals.css, after tailwindcss */
@import "@auction/branding/brand-primitives.css" layer(base);
@import "@auction/branding/lax-system.css" layer(base);
@import "@auction/ui/lax-theme.css";
@import "@auction/staff-ui/theme.css";
@source "../../../../packages/staff-ui/src/**/*.{ts,tsx}";
```

```tsx
import { StaffShell, PageHeader, DataTable, StatusBadge } from "@auction/staff-ui";
import { Receipt } from "@auction/staff-ui/icons";
```

The kit never imports a router: pass your `Link` (e.g. `next/link`) and a `navigate` function.

## Charts and KPI tiles

`src/charts` holds the Home chart kit: the metric registry type and `metricChange`, compact money
(`formatCompactMoney`, `formatExactMoney`), `StaffKpiTile`, `ChartCard` with `TrendChart`,
`SaleColumns`, `ColumnChart`, `BarList` and `StageBars`. Everything is drawn on the server; mount
`<StaffChartIsland />` once on a page with charts for the crosshair, tooltip, arrow keys, phone
readout and table toggle. There is no chart library. The kit sheet shows every component in every
state.

Import the chart kit from `@auction/staff-ui/charts`. The package root also exports a `metricChange`
(the shared metric cells' comparison), which hides the chart kit's of the same name; the
`/charts` path carries the chart kit's alone.

A chart an app draws with its own library reads staff tokens and no fixed colours, so it follows
light and dark: `var(--color-staff-accent)` for the main series (Bid navy, with its lighter dark
value), `--color-staff-info-dot`, `--color-staff-subtle` and `--color-staff-danger` for the
others, and `--color-staff-line` for grid and tooltip edges.

## Finance screens

`src/finance` holds finance screens that more than one admin shows. Import them from
`@auction/staff-ui/finance`. `AccountingQueueList` is the Accounting queue (tabs, list, details
sheet, Try again and Release); `accounting-queue.vm` has the row view model and copy it is built
on, and `@auction/staff-ui/finance/testing` has a row fixture for tests.

A screen here knows no route, router, toast, sign-in flow or company. The admin that shows it gives
it those as `ports` (`href`, `navigation`, `actions`, `stepUp`, `notify`, `refresh`) and names its
list (`listKey`) and the product the documents come from (`sourceName`). Each admin keeps a small
client wrapper that wires its own routes and server actions, and keeps the page and data loading
on the server.

## Tokens

The values live in the LAX system layer (`@auction/branding/lax-system.css`), which the client
workspace reads too. `src/theme.css` names them for Tailwind and keeps only the staff-only steps;
`src/tokens.ts` names the scales for code and tests, and `tokens.test.ts` fails if any of them
drift. The shell sets `data-lax-density="staff"`. Use the scales only; no ad-hoc values.

| Scale | Steps | Use |
| --- | --- | --- |
| Spacing | 4px unit, 4/8 rhythm: 4, 8, 12, 16, 20, 24, 32, 40, 48 | Tailwind `1 2 3 4 5 6 8 10 12`; `0.5` only for 2px optical nudges |
| Type | `text-staff-2xs` 11/16, `xs` 12/16, `sm` 13/20, `md` 14/20, `lg` 16/24, `xl` 20/28 | Outfit for the interface, Montserrat (`font-staff-display`) for page titles only; `tabular-nums` for money, counts and dates in tables. 12px is the floor for words; `2xs` is for digits in counters and `kbd` glyphs only |
| Weight | 400, 500, 600 | Body, interactive labels, titles |
| Radius | `rounded-staff-xs` 4, `sm` 6, `md` 8, `lg` 12 | One role per step: badges and checkboxes; controls and menu items; menus, popovers and toasts; cards, tables, notices, dialogs and sheets |
| Control height | `h-control-xs` 24, `sm` 32, `md` 36, `lg` 40 | Inline; compact (toolbars, filters); default (forms); the ⌘K field. Coarse pointers grow to 44 (`staff-target`) |
| Row height | 36 compact, 44 comfortable | "Rows" in the Display menu; comfortable for lists whose first cell has a second line |
| Border | 1px hairlines; focus ring 2px offset 2px (inset for rows) | `staff-focus`, `staff-focus-inset` |
| Elevation | flat + hairline; `shadow-staff-xs`; `md`; `lg` | Page, cards, tables; secondary buttons; menus, popovers, bulk bar; dialogs, sheets, ⌘K |
| Icons | lucide, 1.75 stroke; 14, 16, 20 | Badges and compact controls; controls and nav; empty states |
| Layout | nav 240 (56 collapsed), top bar 52, content max 1280, panel 480/640 | |
| Field width | `max-w-staff-field-count` 96, `money` 160, `date` 208 | Cap a field at the width of its longest value (`boxClassName` on the input), so its size says what it expects; free text keeps the column |
| Sticky layers | `--spacing-staff-top-bar` 52, `table-header` 36, `bulk-bar-clearance` 72 | The page's scroll padding while each is on screen, so focus is never hidden under them (WCAG 2.4.11) |

### Colour

Every colour is a `light-dark()` pair, so one declaration serves both themes; the scheme follows
`.dark` on `<html>` (both apps' theme switch) or `data-staff-theme="system"`.

- **Neutrals**: `canvas` (page), `surface` (cards, tables), `sunken` (nav, tracks), `raised`
  (menus, dialogs); `line-subtle`, `line`, `line-strong`, `line-hover`; `fg`, `muted`, `subtle`,
  `disabled`; `ink` and `on-ink` for primary buttons and selected controls.
- **Control border**: `control-border` and `control-border-hover` are the only edge of inputs,
  selects, pickers, the money input, checkboxes, radios and the switch's off track. They keep at
  least 3:1 against every surface in both themes (WCAG 1.4.11), which `tokens.test.ts` checks.
  The `line*` hairlines are decorative (cards, tables, secondary buttons) and stay faint.
- **Interaction** is translucent (`staff-overlay-hover`, `-pressed`, `-selected`) so hover reads
  the same on any surface.
- **Status tones**: neutral, info, success, warning, danger, each with `-bg`, `-fg` and `-dot`.
  Labels always name the state; colour is never the only cue. `danger` is red text, `danger-solid`
  the fill behind white text.
- **Product accent**: identity only (product mark, active-nav bar). Navy for Bid admin (#091f5b in
  light mode, its dark-surface value #a5b7e9 in dark mode); neutral ink for lax admin, which has no
  accent yet. Buttons, links, focus, selection and the file dropzone stay neutral in both products
  (LAX colour rule, `docs/DESIGN_SYSTEM.md`). `StaffShell` sets `data-staff-product` on itself, its
  phone drawer and, through `useStaffLayer`, every layer the kit portals (menus, dialogs, sheets,
  tooltips), so the accent is the same wherever the nav shows.

## Components

The primitives both audiences share live in the `@auction/ui` core (`@auction/ui/lax`): Button,
StatusBadge, Menu, Tabs, Count, TextInput and Field, Switch, Notice, Toaster, MetricCell and the
tooltip. Each reads the density its shell sets (`data-lax-density` and `LaxDensityProvider`), so
the client workspace gets the same element one step up the scale. This kit re-exports them under
the names staff pages use (`StaffButton`, `StaffMenu*`, `StaffSwitch`, `StaffToaster`) and adds
only what is staff: `requires` on buttons and menu items, read-only views, and everything below.

- **Shell**: `StaffShell` (grouped, collapsible nav; top bar with ⌘K; product switcher; account
  menu; the keyboard-shortcut registry), `PageHeader`, `StaffBreadcrumbs`, `RecordPager` ("‹ 3 of
  50 ›" with J and K) and `ListRecordPager` (the same from `listRecordPager` /
  `loadListRecordPager`, given the list's ordered ids), `OverflowMenu` (disabled reasons and
  shortcuts per action; steps aside while table rows are selected), `CommandPalette`,
  `AccountMenu`, `useStaffShortcut`, `ShortcutsDialog`.
  The shell's `banner` slot is the one place for a whole-tool bar (impersonation, maintenance):
  pass a `Notice` there (`tone="danger"`, `quiet` when it carries a countdown), full width and
  square, and it sits in the page flow above the top bar, so the page needs no padding for it.
  `formatStaffRoles(labels, platformRole)` builds the account menu's role label and reads as the
  platform role for someone with no staff role.
- **Data**: `DataTable` (typed columns; a default sort that only toggles; selection from the
  whole checkbox cell, Shift+click ranges and "Select all N matching"; bulk-action bar; keyboard
  rows; sticky header and a sticky first column, on by default in `ListPage`, that keeps the
  row's focus ring and active bar; truncation with a full-value tooltip; loading/empty/error;
  stacked list below 768px), `DataTableToolbar`, `DataViews` (built-in and
  saved views), `TableSearch`, `FilterMenu`, `ActiveFilterChips`, `DensityToggle`,
  `TablePagination`, `ListPageSkeleton` (toolbar, density, column widths, action and footnote options), `SectionsPageSkeleton` (stacked section cards; `SectionSkeleton` bodies include `picker` and `orderedList`), `DateRangeFilter` (presets plus two date fields, whole
  London days as `YYYY-MM-DD`), and `parseListState` / `listStateHref` / `updateListState` (view,
  search, filters, sort and page or cursor in the URL, defaults left out).
- **What a row opens** (one rule for every list: [standard](../../docs/design/staff-design-standard.md)
  TBL-8 and PRD-7). Opt-in per list:
  - A record list gives its table `rowHref` and renders the title cell as a link to the same
    href (`PrimaryCell` with `href`). The whole row follows it, Enter opens it, Cmd- or
    Ctrl-click, middle-click and Cmd+Enter open a new tab, Shift-click selects a range, and Back
    restores the scroll and focuses and briefly marks the row. Use `recordHrefInList(href,
    listQuery)` for the href so the record page's `RecordPager` (`listQuery`) pages through the
    same list.
  - A work queue keeps a panel: `useQueuePanel({ param, ids })` gives the open record from the
    URL (it opens from a link even when not on the page shown), `open` for `onRowOpen` (a history
    entry, so Back closes it) and `queue` for `DetailPanel` ("3 of 12", ↑ ↓ and J/K without
    closing). Keep `rowHref` on the table so a new tab opens the record's page; give the panel
    `fullPage` for "Open full page".
    A queue sorted on the page passes its ids in the order shown: `useSortedRows({ data,
    columns, defaultSort })` gives the rows in the table's own order (`sortRows`) with `sort`
    and `onSortChange` for the table.

    ```tsx
    const panel = useQueuePanel({ param: "hold", ids: rows.map((row) => row.id), noun: "hold" });
    <DataTable rowHref={(row) => row.href} onRowOpen={(row) => panel.open(row.id)}
      activeRowId={panel.openId} … />
    <DetailPanel open={Boolean(panel.openId)} onOpenChange={panel.onOpenChange}
      queue={panel.queue} fullPage={{ href: record.href, Link }} … />
    ```
- **Page templates**: every list page is a `ListPage`, every record page a `DetailPage`, so both
  tools read the same.
  - `ListPage`, in one fixed order: the page header (title, one line of purpose, actions with
    Export among the secondary ones); an `AttentionStrip` (one line per issue, linking to the
    filtered view, never dismissable); a `MetricStrip` (at most four numbers in one bordered row,
    with their period; each cell can carry an icon, a tone, a change chip and a sparkline of real
    daily data, and links to the list behind the number when given `href`); then one table surface: view tabs (overflowing into "More"), search ·
    `FilterSheet` · period · `DisplayMenu` (columns, rows, rows per page, reset), the applied
    filters as chips, the table with a `…` menu on every row (`table.rowActions`), and
    pagination. Only the search gets a row of its own: without it, Filter, period and Display join
    the tabs, or a slim row with `resultCount`. The four blocks sit 24px apart and share radius, hairline and fill; from 768px
    the toolbar and the column headers stick under the top bar. Export goes in `exportAction`,
    built from the same query as the rows: `CsvExportMenu`, which says how many rows each
    choice exports and, given `matching`, exports the current filters rather than the page.
    Loading, empty, no results, error with retry, read-only and no access are props of the
    template.
    `scripts/check-staff-list-template.mjs` fails CI for a new list page built without it.
  - `DetailPage`: breadcrumbs and the record pager, title with status, key facts and actions, a
    summary card, an optional notice and tabs, then sections beside a rail for activity. Its
    `reference` (`{ value: "LAX-10432", label: "Order ID" }`) puts the record's ID beside the
    title as a `CopyableId`, so it copies in one click (PRD-4).
  - Parts: `MetricStrip`, `AttentionStrip`, `FilterSheet`, `DisplayMenu` and
    `useColumnVisibility`, `RowActions` and `rowActionsColumn`, `AccessDeniedState`,
    `ViewOnlyBadge`, `OverflowTabs`.
  - `AccessDeniedState` takes `page` (required), `openedBy` and `actions`, as the public kit does.
    The staff `openedBy` accepts `string | readonly string[]`; the public kit takes `string | null`.
  - `RouteErrorState` for every staff `error.tsx`: the nav label as the title ("Payments could
    not load", from `loadFailedTitle`, which is also the `ListPage` error default), one
    sentence, "Back to overview", then "Try again" as the primary action, last, and a `report`
    hook so the error is always reported.
  - `FormPage` takes the same `access` (`full`, `read-only`, `denied`), or `editRequires`, as
    `DetailPage`. Read-only shows "View only", drops the primary action and renders the form as a
    `StaffReadOnly` view. Inside any read-only view a `StaffButton` marked `edits` (Save, Upload,
    Remove) is left out, so view-only staff see values, not greyed controls (PRM-3).
  - `NeedsWiderScreen` wraps a desktop-only tool: below 1024px it shows a `Notice` ("Live
    clerking needs a screen at least 1024px wide.") and an optional `narrow` view instead (MOB-2).
  - Cells, so a value never looks two ways: `PrimaryCell` (the row's link, optional muted second
    line), `CellLink`, `StaffDate` (London date, exact time with BST/GMT on hover), `StaffMoney`
    in `numeric` columns, and one muted dash (`EmptyValue`) for anything empty, added by the
    table itself.
  - Record panel (`DetailPanel`) and `DetailPage` share one header: title, status, a `meta` line
    of facts, actions and the `…` (`overflow`), then a notice, the summary, sections and
    activity. The summary never repeats a meta fact or a `headerFacts` label (what the title,
    badges or description show), and focus starts on the title.
  - Menus (`StaffMenu`, so `OverflowMenu` and `DisplayMenu` too) are non-modal by default.

  ```tsx
  <ListPage
    title="Payments"
    description="Buyer payments for won lots."
    Link={Link}
    listKey="bid-admin.payments"
    exportAction={<ExportButton filters={controller.exportFilters(query)} … />}
    attention={[{ id: "review", count: 10, label: "payments need manual review", href }]}
    metrics={{ label: "Payments summary", period: "All payments", items }}
    views={<DataViews … />}
    search={<TableSearch fullWidth … />}
    filters={<FilterSheet sections={…} onApply={…} />}
    activeFilters={chips}
    onClearFilters={clear}
    filtered={filtered}
    empty={{ title: "No payments yet" }}
    table={{ columns, data, getRowId, defaultSort, rowActions: { label, actions } }}
    pageSize={{ value: 50, onChange: (size) => navigate(hrefWithLimit(size)) }}
    pagination={{ summary: "1–50 of 312 payments", prevHref, nextHref }}
  />
  ```
- **Overview**: `AttentionList` (queues that need someone, linking to the filtered list).
- **Record pages**: `Section` (with an optional `status` slot: a `StatusBadge` beside the
  title, for a section whose state is the point of it; the title keeps its style),
  `StepList` (a short process as steps, each with a state dot, its facts and a date; the state is
  also read out, so colour is never the only signal), `KeyValueList`, `Timeline`, `RelativeTime`,
  `TruncatedText`,
  `StatGrid`, `ProgressBar`, `StatusBadge` with
  `defineStatusMap` (one map per domain status), `Notice` (info, warning or danger line above
  the work it concerns), `DangerZone` and `DangerZoneAction`.
  `WhereItIsSection` and `WhereItIsChip` draw where an original is (hollow marker = buyers can't
  see it yet, filled = they can, tick = sold). The words come from the artwork register contract;
  the kit only draws the chip and facts it is given. `SourcedField` and `SourceMark` show a value
  another system owns ("From Zoho"): read-only, full contrast, changed at its source.
- **Pictures**: `CellThumbnail` (32px, in a list row, or through `PrimaryCell thumbnail`),
  `RecordThumbnail` (56px, beside a title), `RecordImage` (4:3 in a panel) and `ImageGallery`
  (square tiles and a viewer) are all built on `StaffPicture`, which keeps one rule: a record with
  no picture (`src: null`) and a picture that cannot load, including one that failed before the
  page hydrated, show the same shared hatch (`MediaPlaceholder`) with no label, in the same box,
  never a crossed-out icon, an empty box or the browser's broken-image glyph. Staff frames carry
  no label, so `title` or `alt` is what assistive tech hears. Pass `src: null`, not `""`. The
  hatch's look belongs to `MediaPlaceholder`; do not restyle it here. People are the exception:
  `StaffAvatar` shows initials.
- **Panels**: `DetailPanel` (side sheet, full screen below 640px with the footer in view; asks
  before closing over unsaved changes; `queue` and `fullPage` for work queues), `useQueuePanel`,
  `StaffDialog`,
  `ConfirmActionDialog` (Cancel focused first; `tone` default, `danger` (red, cannot be undone) or `warning` (amber, risky but can be undone); optional audited `reason` and
  `typedConfirmation`; the dismiss button stays "Cancel", or "Keep <object>" only when the action
  is itself a cancel), `StepUpDialog` (with an inline `error`), `StepUpNotice` and
  `useStaffStepUp` (the `step_up_required` contract), `StaffToaster`, `toastUndo`, `useOptimisticState`.
- **Formatting**: `formatStaffDate`, `formatStaffTime`, `formatStaffDateTime` (with a BST or GMT
  label where the moment matters), `formatStaffRelative`, `formatStaffMoney` (minus sign, ISO code
  for other currencies), all in London time. `formatStaffMoneyRange` writes a range the same way
  ("£2,000.00 – £3,000.00", the ISO code once after the range). `formatStaffRoles` joins a
  person's roles ("Cataloguer and Fulfilment") and falls back to their platform role.
- **Shared status tones**: `STAFF_STATUS_TONES` and `staffStatusTone(family, status)` give
  payment, refund and publishing states one tone in both tools (CRF-7). Draft, refunded and
  cancelled are neutral; red is for failures. Each app's status map keeps its own labels and
  reads its tones from here.
- **Forms**: `Field` (label, hint, inline error, wired by context), `TextInput`, `TextArea`,
  `MoneyInput` (pounds on screen, pence in data), `DateInput` and `DateTimeInput` (typed dates,
  an optional calendar, a 24-hour clock and a fixed London zone label), `useUnsavedChanges`,
  `UnsavedChangesGuard` and `confirmDiscardChanges` (ask before unsaved changes are lost),
  `FileDropzone` (drop or browse; the native
  file input stays inside, visually hidden), `FocalPointPicker` (mark where a picture's subject is by
  click, drag or arrow keys; each move is announced politely; the marker's white-and-black ring is a
  documented exception to the colour tokens, as it must show on any photograph), `EnumSelect` (closed lists, e.g. valid next
  states), `EntityPicker` (search records by name), `FormSection`, `FieldRow`, `FormActions`,
  `FormErrorSummary` (takes focus, links focus each field), `StaffCheckbox`, `StaffRadio`,
  `StaffSwitch`, `ChoiceRow`,
  `SegmentedControl`, `TabNav`.

## Keyboard

⌘K / Ctrl+K opens search from anywhere, and `?` lists every shortcut that works on the page. `/`
focuses the list's search and `f` opens its filters. J and K from anywhere on a list page land on
the rows. In tables: arrows or J and K move between rows, Enter opens the row,
Space or X selects it, Shift extends the selection, Escape clears it. On a record opened from a
list, J and K move to the next and previous record. Panels and dialogs trap focus, close on Escape
and return focus to what opened them.

Pages add keys with `useStaffShortcut({ id, keys, label, group, handler })`. Single-key shortcuts
never fire while typing in a field, and people can turn them off from the account menu.
