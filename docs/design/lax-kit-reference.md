# LAX kit reference

The one reference for the shared LAX kit, `@auction/ui/lax`: which component to use, when, and how.
It describes what is on `main` in [`packages/ui/src/lax`](../../packages/ui/src/lax). Every
statement here comes from that code (its doc comments, props and CSS) or from the design doc
cited next to it. If this page and the code disagree, the code is right; fix this page.

See every element in every state on the kit pages: `/admin/kit` in Bid admin (staff density) and
`/dev/kit/client` (client density) ([DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md), "Canonical sources").

Contents: [1 Principles](#1-principles) · [2 Tokens](#2-tokens) ·
[3 Components](#3-component-catalogue) · [4 Patterns](#4-patterns) ·
[5 Migration](#5-migration-map-and-the-kit-adoption-ratchet) ·
[6 Gaps and work in progress](#6-gaps-and-work-in-progress)

---

## 1. Principles

Only rules the repo already states. Each line names its source.

| Principle | What it means for a builder | Source |
|---|---|---|
| **One LAX family** | One token layer (`lax-system.css`) and one kit for the staff tools and the client workspace. `@auction/staff-ui` re-exports the kit under its staff names. Shared fonts are Montserrat and Outfit only. | [`lax-system.css`](../../packages/branding/public/lax-system.css) header; [`lax/index.ts`](../../packages/ui/src/lax/index.ts); [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md#lax-colour-rule-one-palette-one-accent-per-product) |
| **One accent per product** | Each product owns one accent (lax bid navy, lax shop aubergine, lax account teal; lax art not chosen yet). Accents are not in `lax-system.css`. Shared controls (Button, links, focus rings, tabs, toggles, form controls) stay neutral. Status colours never take an accent. Components never name another product's accent; apps map theirs to `--color-product-accent`. | [DESIGN_SYSTEM.md, "LAX colour rule"](../DESIGN_SYSTEM.md#lax-colour-rule-one-palette-one-accent-per-product); `lax-system.css` ("Product accents are not here") |
| **Density: client vs staff** | The shell sets `data-lax-density="staff"` or `"client"` (`laxDensityAttributes`), and wraps portalled layers in `LaxDensityProvider`. The two share every token and differ only in type step (13 vs 14px), control height (32 vs 36px, 44px for clients on phones and touch screens), row height (36 vs 64px) and a few element sizes. With no density set, primitives draw at the staff step. | [`density-attributes.ts`](../../packages/ui/src/lax/density-attributes.ts), [`density.tsx`](../../packages/ui/src/lax/density.tsx), `lax-system.css` ("Density"), [`theme.css`](../../packages/ui/src/lax/theme.css) header |
| **Light and dark** | Every colour is a `light-dark()` pair, so one declaration serves both schemes. The one exception is the saleroom display scheme (`data-lax-scheme="display"`, see "On-media and display colour"), whose `lax-display-*` colours are plain values. The product sets `color-scheme` on the root. A part that keeps one scheme sets `data-lax-scheme="dark"`/`"light"`. | `lax-system.css` header and "Fixed scheme" |
| **Designed for 375 px** | Every screen is designed for light, dark and 375 px. Pages are reviewed with screenshots at 1440 and 375 px, light and dark. Dialog, Drawer and pickers are phone first (bottom sheet below `md`). | [decision-pack-2026-11-17.md](./decision-pack-2026-11-17.md) (rules applied throughout); [lax-bid-kit-adoption-plan.md §7](./lax-bid-kit-adoption-plan.md#7-pr-plan); [`dialog.tsx`](../../packages/ui/src/lax/dialog.tsx) |
| **Quick, quiet motion** | Every press answers within 100 ms; leaving is faster than arriving; no bounce. Only loaders and the live dot loop. Staff tools move less. CSS only, compositor only (transform and opacity). Nothing hidden at rest. | [motion.md, "Principles"](./motion.md#principles) |

---

## 2. Tokens

Values live once in [`packages/branding/public/lax-system.css`](../../packages/branding/public/lax-system.css)
(scales and roles documented in `packages/branding/src/lax-system.ts`). [`@auction/ui/lax-theme.css`](../../packages/ui/src/lax/theme.css)
names them for Tailwind. Import order in an app:

```css
@import "@auction/branding/lax-system.css" layer(base);
@import "@auction/ui/lax-theme.css";
```

Use the Tailwind name in components (`bg-lax-surface`, `rounded-lax-control`, `text-lax-ui`). Use
the CSS variable (`--lax-*`) only in CSS.

### Colour (`--color-lax-*` → `bg-lax-*`, `text-lax-*`, `border-lax-*`)

| Token | Purpose |
|---|---|
| `canvas`, `page`, `side`, `surface`, `sunken`, `raised` | Surfaces. Canvas is the staff page, page is the client page, surface is a card or field, sunken is a quiet group or read-only field, raised floats |
| `paper`, `plate` | The warm paper plate of an empty state; `plate` is the drawing's ink (the foreground unless a product sets `--lax-plate-ink`) |
| `hover`, `pressed`, `selected` | Translucent interaction overlays, the same on any surface (also as `lax-overlay-hover/pressed/selected` utilities) |
| `line`, `line-subtle`, `line-strong`, `line-hover` | Hairlines (decorative, faint) |
| `control-edge`, `control-edge-hover` | The only boundary of a field, select, checkbox, radio or off switch (3:1) |
| `fg`, `muted`, `subtle` | Text: main, secondary, tertiary |
| `ink`, `ink-hover`, `ink-pressed`, `on-ink` | Primary button fill and its label |
| `focus` | The focus ring (follows the text colour) |
| `thumb` | A switch thumb when off |
| `scrim` | The dimmer behind overlays |
| `disabled-fg`, `disabled-bg`, `disabled-border` | Disabled controls (label still 3:1) |
| `neutral`, `info`, `accepted`, `success`, `warning`, `danger` × `-bg`, `-fg`, `-dot` | Status tones: tint, text (4.5:1 on its tint in both schemes) and dot. `accepted` is violet: work the house has taken on |
| `danger`, `danger-solid`, `danger-solid-hover`, `danger-solid-pressed`, `on-danger` | Danger as text, icon or edge; and as a solid fill behind white text |
| `live-dot` | The live-now dot (live is a state, not an alarm) |
| `footer-bg`, `footer-fg`, `footer-muted`, `footer-line` | The public footer of every product |

There is no accent token in the kit. Products set `--color-product-accent` themselves (§1).

### On-media and display colour

On-media values are in [`lax-system.css`](../../packages/branding/public/lax-system.css) and
mapped in [`theme.css`](../../packages/ui/src/lax/theme.css); display colours are in
[`display-scheme.css`](../../packages/ui/src/lax/display-scheme.css).

**On-media.** Text and controls drawn on a picture read against a backdrop nobody has seen, so use
these instead of `text-white`, `bg-black/60` or a palette colour. They are `light-dark()` pairs; the
dark scheme has a stronger scrim and softer text.

| Token | Purpose |
|---|---|
| `on-media` | Text and icons on a picture |
| `on-media-muted` | A quieter line (caption, count) |
| `media-scrim` | The dense end of a gradient behind a caption |
| `media-chip` | A small pill behind a count or control on a picture |

`lax-media-scrim-b` and `lax-media-scrim-t` draw a gradient from clear to `media-scrim`, dense at the
bottom or top edge. Put the text in the dense end:

```tsx
<div className="relative">
  <img src={src} alt={alt} />
  <p className="lax-media-scrim-b absolute inset-x-0 bottom-0 p-3 pt-10 text-lax-on-media">{title}</p>
  <span className="absolute right-2 top-2 rounded-lax-pill bg-lax-media-chip px-2 text-lax-on-media">3</span>
</div>
```

`on-media` and `on-media-muted` keep 4.5:1 on the scrim and the chip over a pure white and a pure black
picture, in both schemes (`media-tokens.test.ts`). Check a real picture on the darkest and lightest
one in the set.

**Display scheme.** The saleroom projector keeps one dark look whatever the page theme. Set
`data-lax-scheme="display"` on its root and use the `lax-display-*` colours (`bg-lax-display-bg`,
`text-lax-display-fg-85`, `border-lax-display-line-10`, `bg-lax-display-good-bg`). Each value is the
Tailwind palette colour the projector paints today, at the same strength, so replacing a palette
class changes no pixel. They are plain values, not `light-dark()` pairs.

| Group | Tokens | Replaces |
|---|---|---|
| Ground and panels | `bg`, `panel`, `panel-90/70/60/50`, `inset-40`, `thumb`, `dim-50`, `chip-10` | `neutral-950`, `neutral-900` (and `/90 /70 /60 /50`), `neutral-950/40`, `neutral-800`, `neutral-700/50`, `neutral-100/10` |
| Text | `fg`, `fg-90/85/80/70/60/55/50/45/40` | `text-white`, `text-white/NN` |
| Fills and lines | `fill-5/10`, `line-10/15/20` | `bg-white/NN`, `border-white/NN`, `ring-white/10` |
| Good | `good-bg`, `good-fg`, `good-line`, `good-soft-bg`, `good-soft-line`, `good-note`, `good-wash` | emerald: leading bid, live session, sold |
| Caution | `warn-bg`, `warn-fg`, `warn-line`, `warn-note` | amber: fair warning, paused, reconnecting |
| Problem | `bad-fg` | `text-red-300` |

`display-scheme.test.ts` keeps every token equal to its palette entry and checks contrast: main and
secondary text at 4.5:1 on the ground and on a panel, the status pills on their fill, and the quietest
labels (`fg-55` to `fg-40`) at 3:1.

### Type

| Token | Purpose |
|---|---|
| `text-lax-2xs` (11/16) | Digits in counters and kbd glyphs only |
| `text-lax-12` … `text-lax-28` (12, 13, 14, 16, 18, 20, 24, 28) | Interface and content steps, on the 4px grid, each with its own line height |
| `text-lax-32`, `text-lax-40` | Display steps: page titles and the largest marketing headings |
| `text-lax-ui` | The interface step of the current density: 13/20 staff, 14/20 client |
| `text-lax-field` | Text inside a field: 14px, 16px on phones and touch screens outside staff density, so iOS never zooms on focus |
| `font-lax`, `font-lax-display` | Outfit-first body stack; Montserrat display stack |
| `pageTitleClass` | The one page `h1`: 24/32 on phones, 28/36 from `md`, Montserrat 600 ([`styles.ts`](../../packages/ui/src/lax/styles.ts)) |

Typography has no component on purpose: use `text-lax-*` and `pageTitleClass` on the element
([`surface.tsx`](../../packages/ui/src/lax/surface.tsx)).

### Spacing, size and layout

The kit has no spacing scale of its own; it uses Tailwind's 4px steps. It names these sizes:

| Token | Purpose |
|---|---|
| `h-lax-control-xs` (24px) | Inline controls: kbd, row icons |
| `h-lax-control-sm` / `-md` / `-lg` (32 / 36 / 44px) | Compact (staff toolbars), default (forms, client desktop), touch |
| `--lax-density-control`, `--lax-density-row` | The control and row height of the current density |
| `lax-target` utility | Grows a control to 44px under a coarse pointer, and in client density below `md` |
| `--breakpoint-sm/md/lg/xl` (40/48/64/80rem) | One set of breakpoints for every LAX product; "a phone is below md". Mirrors `--lax-bp-*` (a test keeps them equal) |

### Radius (`rounded-lax-*`)

| Token | Purpose |
|---|---|
| `badge` (4px) | Badges, kbd, link focus outline |
| `control` (6px) | Buttons, fields, menu items |
| `menu` (8px) | Menus, popovers, toasts |
| `card` (12px) | Cards and dialogs |
| `pill` | Filter chips and other full pills |

### Shadow (`shadow-lax-*`)

| Token | Purpose |
|---|---|
| (none) | Level 0: flat with a hairline |
| `xs` | Secondary buttons and resting cards |
| `md` | Menus, popovers, toasts, tooltips |
| `lg` | Dialogs, sheets, the search palette |

### Z-index (`--lax-z-*`, CSS variables only)

| Token | Purpose |
|---|---|
| `base` (0) | The page |
| `raised` (10) | A card or badge lifted over its neighbours |
| `sticky` (40) | In-page sticky bars |
| `chrome` (50) | The site header and the dock under it |
| `overlay` (60) | Dialogs, sheets and drawers with their scrim |
| `floating` (70) | A menu or popover opened from inside an overlay |
| `toast` (80) | Toasts (Sonner still uses its own default until it reads this) |

The impersonation banner (200) and skip link (100) sit outside the scale on purpose.

### Focus

`--lax-focus-width` and `--lax-focus-offset` (2px each). Use the `lax-focus` utility (ring outside)
or `lax-focus-inset` (rows and cells). The ring never animates: every focusable element carries the
ring colour at rest (`lax-system.css`).

### Motion

Tokens in `lax-system.css`; full table, staff values and rules in [motion.md](./motion.md#tokens-mo1).

| Token | Purpose |
|---|---|
| `--lax-motion-press` | Button or card press |
| `--lax-motion-hover` | Colour, underline, border, background on hover/focus. Also Tailwind's default for a bare `transition-*` |
| `--lax-motion-enter` / `--lax-motion-exit` | Menus, popovers, tooltips, toasts, tab content (`duration-lax-enter` utility) |
| `--lax-motion-fade` | Tooltips; the one fade kept under reduced motion |
| `--lax-motion-panel` / `--lax-motion-panel-exit` | Dialogs, sheets, drawers, phone menu |
| `--lax-motion-lift` | Card frame lift (staff cards do not lift) |
| `--lax-motion-page-out` / `--lax-motion-page-in` | Page cross-fade |
| `--lax-motion-morph` | Artwork image card → page |
| `--lax-motion-media` | Slow card image zoom |
| `--lax-motion-skeleton-delay`, `--lax-motion-pulse` | Skeleton hidden for the first 150 ms; one pulse |
| `--lax-motion-settle`, `--lax-motion-reveal`, `--lax-motion-reveal-slow` | Editorial reveals only, never controls, menus or dialogs |
| `--lax-ease-out` / `-in` / `-emphasize` / `-pulse` / `-decelerate` | Arriving and hover / leaving / dialogs and morph / skeleton pulse / editorial |

Under `prefers-reduced-motion: reduce` or `data-reduce-motion="force-reduce"`, every movement
duration is `0ms`; the fade, skeleton timings and easings stay. `force-allow` keeps them.
Never write a literal duration or easing in a component.

---

## 3. Component catalogue

**Imports.** `@auction/ui/lax` is the barrel. Some parts are subpath-only, so pages that do not use
them do not load their code: `notify`, `notify-core`, `page-skeleton`, `notice-live`,
`dismissible-notice`, `empty-state-action`, `full-screen-dialog`, `drawer-panel`, `dialog-dense`,
`radio-group`, `radio-option`, `marker-chip`, `sort-button`, `dashboard-eyebrow`
([`index.ts`](../../packages/ui/src/lax/index.ts) comments, [`package.json`](../../packages/ui/package.json) `exports`).
Most parts also have their own subpath (`@auction/ui/lax/<file>`); these do not: `sparkline` (barrel; `sparklinePoints` also `/helpers`), `return-focus` (barrel only), `toast-durations`, `metric-change`, `tabs-fit`, `token-split` and `shortcut-key-caps` (barrel or `/helpers` only), and `scrim` (internal, not exported); on a route with a JS budget (lax bid
Home) import by subpath, not the barrel ([adoption plan §7, A1](./lax-bid-kit-adoption-plan.md)).
Server components import plain values (formatters, class lists, constants) from
`@auction/ui/lax/helpers` ([`helpers.ts`](../../packages/ui/src/lax/helpers.ts)).

**Links.** The kit never imports a router. Pass your app's link (`next/link`) as `Link` / `linkAs`;
without it a plain `<a>` renders ([`link.tsx`](../../packages/ui/src/lax/link.tsx)).

**Overlays and density.** Every portalled layer (menu, tooltip, dialog, toast) reads
`useLayerAttributes()` so it keeps LAX type and the density of where it was opened.

"Replaces" names the older `@auction/ui/components/*` module the kit-adoption ratchet counts
(`OLDER_MODULES` in [`scripts/kit-adoption-rule.mjs`](../../scripts/kit-adoption-rule.mjs)) or the
gap module from the [adoption plan §6](./lax-bid-kit-adoption-plan.md#6-kit-gaps--add-to-the-kit-first).

### 3.1 Layout

#### `Surface`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/surface`
- **Use for:** a card or a framed section. **Not for:** lists of records (use `RecordList`) or text styling.
- **Props:** `as` (`section`, `article`, `li`…; default `div`), `variant` (`card` framed with shadow · `section` lighter frame with padding · `inset` sunken grouped list · `quiet` sunken, no frame), `padding` (`none` · `sm` · `md` · `lg`), `interactive` (hover tint and a ring while something inside has focus).
- **A11y:** a plain box unless `as` names a landmark or list item.
- **Replaces:** `surface`, `card` (K1).

#### `RecordList`, `RecordRow`, `RecordRowMedia`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/record-row`
- **Use for:** one record per row (bids, purchases, consignments, members, documents, settings rows). **Not for:** dense staff tables (staff-ui `DataTable`) or read-only facts (`FactList`).
- **Props (list):** `aria-label`, `variant` (`card` default · `inset` grouped list with `label` and `footer`).
- **Props (row):** `title`, `href` + `linkAs` (whole row opens the record), `leading` (`RecordRowMedia` 48px thumbnail or initials), `meta` (facts joined by "·"), `metaShrink`, `metaNarrow`, `status` (a `StatusBadge`), `value` (one figure) or `figures` (`RecordFigure[]`: `label`, `labelFirst`, `pending`, `note`, `hiddenNarrow`, `roomyWhenAway`), `figuresNarrow` (`lead` · `all`), `aligned`, `action` (at most one inline action), `actionBeside`, `needsYou` (narrow list shows that action full width), `menu` (the "…" menu, e.g. `InlineActionMenu`), `trailing` (decorative mark), `current`, `detail`, `variant`.
- **States:** current (`aria-current="page"`, selected look), pending figure (muted words, never a dash), narrow vs wide (a size container: stacks below 42rem).
- **A11y:** the row link covers the row; its own controls stay clickable above it. `trailing` is hidden from assistive tech. Figures are a description list.
- **Replaces:** `record-row`, `list-row`, `inset-group` (K1).

#### `FactList`
- **Import:** `@auction/ui/lax`
- **Use for:** a short list of labelled facts that are read, not scanned (catalogue details, terms, summaries). Props: `facts` (`{ label, value }[]`).
- **A11y:** a valid `dl` (each row a `div` with one `dt` and one `dd`). Label beside value from 448px, above it below.

#### `FieldRow` — see Forms. `DashboardEyebrow` — see Data display.

#### `Disclosure`, `DisclosureGroup`, `DisclosureItem`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/disclosure`
- **Use for:** `Disclosure` is one panel that opens and closes (optional detail, "show more", a terms block). `DisclosureGroup` with `DisclosureItem`s is several panels that belong together, such as an FAQ. For peer content switched on one page use `Tabs`.
- **`Disclosure` props:** `title` (the always-visible line), `children`, `defaultOpen`, `open` (sets the open state and follows later changes; the reader can still toggle), `onOpenChange` (called after a toggle), `disabled`, `framed` (draws the card frame; without it the panel sits on the page), `headingAs`, `name`, `className`.
- **`DisclosureGroup` props:** `type` (`single` default · `multiple`), `defaultValue` (a string for `single`, a string array for `multiple`), `framed`, `className`. In `single` the items share a `name`, so the browser closes the others when one opens; the open item can always be closed again. The group has no controlled `value`: it takes direct `DisclosureItem` children.
- **`DisclosureItem` props:** `value`, `title`, `children`, `headingAs` (`h2` · `h3` · `h4` · `div`; none by default), `disabled`, `className`.
- **States:** closed, open (the chevron turns through `[open]`), focus ring, hover, disabled.
- **A11y:** each panel is a native `details` with a `summary`, so Enter and Space toggle it and no script runs. The closed answer stays in the page: find-in-page and a link to a fragment inside it open the panel, and crawlers see the text. A question is a control, not a heading, so there is no heading by default and an FAQ keeps the section heading as its outline. `headingAs` puts a heading inside the summary (the HTML spec allows it) for a panel that should be in the outline. `disabled` renders the title greyed out and not focusable (`details` cannot be disabled), with the body shown only when the panel is open.
- **Motion:** the chevron turns on the token; the panel opens at once. The open fade (`::details-content` in `motion.css`, honouring staff density and reduced motion) ships in a separate change. Content sits in one wrapper element.
- **Replaces:** `accordion`, `collapsible` (moving them is ongoing, §6).

### 3.2 Actions

#### `Button`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/button`
- **Use for:** every action. **Not for:** navigation (use `ButtonLink` or `TextLink`).
- **Variants:** `primary` (one per view, ink fill) · `secondary` (default; 3:1 edge, no fill) · `ghost` (toolbars, rows) · `danger` (the final destructive confirm, red fill) · `danger-secondary` (a destructive action that opens that confirm) · `link` (underlined text action).
- **Sizes:** `sm` 32 · `md` 36 (default) · `lg` 44 at every pointer · `icon-xs` · `icon-sm` · `icon-md` · `icon-lg`. In the client workspace every size grows to 44px on a phone.
- **Props:** `icon` (leading), `loading`, `disabledReason`, `asChild`, `type` (defaults to `button`).
- **States:** hover and pressed (fill steps or overlay), focus (`lax-focus` ring), `disabled` (native, grey tokens), `disabledReason` (stays focusable with `aria-disabled`, press swallowed, reason in a tooltip), `loading` (the spinner replaces the leading icon, width kept, `aria-busy`, keeps its colours, ignores repeat presses).
- **Motion:** colour on `--lax-motion-hover`; press scale 0.98 (`lax-press`) except text-shaped, disabled, `aria-disabled` and loading buttons; staff pages colour only.
- **Replaces:** `button`, `loading-button`, `Button`/`buttonVariants` from the `@auction/ui` root. `buttonVariants` is for use inside the kit only.

#### `ButtonLink`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/button-link`
- **Use for:** a link that looks like a button, safe from a server component (use it instead of `Button asChild` with a server-built `<Link>`). Props: `href`, `Link`, `variant`, `size`, `icon`, `prefetch`, `scroll`, `replace`.

#### `TextLink`, `InlineTextLink`
- **Import:** `@auction/ui/lax` (or their subpaths). Both are server-safe.
- **`TextLink`:** a stand-alone link or "View all": ink, underlined, `text-lax-ui` medium. Props: `href`, `Link`, `chevron` ("View all" chevron), `external` (new tab, external icon and "(opens in a new tab)" for screen readers).
- **`InlineTextLink`:** a link inside a sentence; takes the sentence's size, weight and colour and wraps.
- **States:** underlined at rest (never colour alone), heavier underline on hover, `lax-focus` ring, `aria-disabled` greys it.

#### `InlineActionMenu`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/inline-action-menu`
- **Use for:** the "more" button at the end of a row. Props: `label` ("Actions for Watercolour, 1962"), `items` (`{ type: "item", label, onSelect, icon?, disabled?, disabledReason?, destructive? }` or `{ type: "separator" }`).
- **Behaviour:** an icon button at least 44px square; choosing closes the menu, then runs the item on the next frame so a dialog it opens takes and returns focus cleanly. Destructive items go last, after a separator.
- **Replaces:** `inline-action-menu` (K2).

#### `FilePickerButton`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/file-picker-button`
- **Use for:** opening the file chooser; pages never draw a file input. Props: `onFiles`, `accept`, `multiple`, plus every `Button` prop (`disabledReason` stops the chooser opening).
- **Replaces:** `file-upload-trigger` (button mode; for a drop area use `FileDropzone`).

#### `FileDropzone`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/file-dropzone`
- **Use for:** a drop area for files over `FilePickerButton`. Props: `onFiles` (files that passed), `onReject` (`{ file, reason: "type" | "size" | "count" }[]`), `accept` (input-style: `application/pdf,.jpg,image/*`), `multiple`, `maxSize` (bytes), `maxFiles`, `disabled`, `disabledReason`, `error` (the caller's failure; wins over a rejection), `prompt`, `buttonLabel`, `hint` (the limits in words, read with the button), `buttonProps`.
- **States** (`data-state`): `idle` · `drag-over` (only for drags that carry files) · `disabled` · `error`. Limits apply to drops and to the chooser alike; a rejected file is named in a polite live line under the button.
- **A11y:** the area has no role and takes no focus; the button is the keyboard and screen-reader path, described by the hint and the error. Dragging is never the only way in.
- **Helpers:** `fileMatchesAccept`, `checkFiles`, `formatFileLimit` (plain values in `@auction/ui/lax/helpers` for tests and server-side re-checks; the server must still validate).
- **Replaces:** `file-upload-trigger` with `dropzone`.

#### `SelectionBar`
- **Import:** `@auction/ui/lax`
- **Use for:** bulk actions while rows are picked. Props: `count` (hidden at 0), `noun` (`["notification", "notifications"]`), `onClear`, `children` (actions; the last is the main one).
- **A11y:** announced when the count changes; stays at the bottom of the window above the phone tab bar.

### 3.3 Forms

Every control reads its label, hint, error, required and disabled state from the surrounding `Field`,
so ids are never wired by hand.

#### `Field`, `FieldError`, `ReadOnlyView`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/field`
- **Props:** `label`, `description` (hint), `error` (shown under the control and marks it invalid), `announce` (`role="alert"` for a field that already has focus when it fails), `optional` (the one way to mark optional: "Optional" beside the label; required is the default, no asterisks), `quiet` (hide "Optional", for filters), `labelHidden`, `disabled`, `id`.
- **A11y:** label `for` the control; `aria-describedby` = hint + error; `aria-invalid`; `aria-required` on controls inside a required field (CSW-16).
- **`FieldError`:** the inline error for a checkbox or radio row outside a `Field`.
- **`ReadOnlyView`:** shows a form as a record: fields show values at normal contrast with no editing look.
- **Replaces:** `label`, `field-variant`, `floating-label-input`.

#### `FieldRow`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/field-row`
- **Use for:** fields side by side, never a `grid-cols-*` wrapper (the field-row guardrail flags that). Labels, hints, controls and errors share grid rows, so a hint never pushes a neighbour out of line.
- **Props:** `columns` (2 · 3 · 4), `from` (`base` · `sm` default · `md` · `lg`), `gap` (2–6).

#### `TextInput`, `TextArea`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/input`
- **Props:** `size` (`sm` · `md` · `lg` 44 at every pointer), `leading`, `trailing`, `invalid`, `boxClassName` (outer box), plus native input props. `TextArea` defaults to `rows={3}`.
- **States:** hover edge, focus ring on the box, invalid (danger edge), disabled (sunken, grey), read-only (sunken; in a `ReadOnlyView` a plain value).
- **Replaces:** `input`.

#### `MoneyInput`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/money-input`
- **Use for:** every amount (CSW-12). `value` and `onValueChange(pence, parsed)` are whole pence (null when empty or unreadable; `parsed` tells empty from invalid).
- **Behaviour:** leading "£", decimal keypad on phones, reads "5,000", "£5,000", "5000.50"; text stays as typed while focused and is tidied to two decimals on blur; tabular figures.

#### `PasswordInput`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/password-input`
- **Behaviour:** its own 44px "Show password" toggle (`aria-pressed`), Caps Lock line in a polite live region, `autoComplete="current-password"` by default (pass `new-password` when setting one) (CSW-21).
- **Replaces:** `password-input`.

#### `TokenInput`
- **Import:** `@auction/ui/lax`
- **Use for:** several short values in one field (emails to invite, tags). Props: `value`, `onValueChange`, `validate` (reason or null), `normalise`, `removeLabel`.
- **Behaviour:** comma, semicolon, space or Enter finishes a value; paste adds all; Backspace in an empty field takes the last chip back. An invalid chip has the danger edge and its reason as its description.

#### Choosing one value

| Need | Use |
|---|---|
| A few options as a menu button (a filter, a role in a row) | `SelectMenu` |
| A filter or short list with the platform picker | `NativeSelect` |
| Many options, with search (country, category) | `Combobox` (more than five options) |
| A short list of radios | `RadioGroup` + `RadioOption` |
| A few choices that need a sentence each | `RadioCardGroup` |
| A setting shown as cards (alert style, export format) | `PresetCards` |
| Two to four view settings in one control | `SegmentedControl` (Navigation) |
| A number or range by dragging | `Slider` |
| On/off | `Switch`, or `ToggleRow` for a settings row |

#### `SelectMenu`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/select-menu`
- **Props:** `value`, `onValueChange`, `options`, `label` (spoken before the choice: "Role for …"), `size` (`sm` · `md`), `disabled`.
- **A11y:** a menu of radio items; the button is named "label: current".
- **Replaces:** `select` (with `NativeSelect`).

#### `NativeSelect`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/native-select`
- **Props:** `value`, `onValueChange`, `options`, plus native select props. A wheel on a phone, a list on a computer, in the shared field box.

#### `Combobox`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/combobox`
- **Props:** `value` ("" for none), `onValueChange`, `options` (`value`, `label`, `keywords`, `shortLabel`, `disabled`), `placeholder`, `searchPlaceholder`, `emptyLabel`, `searchLabel`, `compact` (bare trigger inside another control), `invalid`, `disabled`, `contentClassName`.
- **Behaviour:** a popover from `md` up and a bottom sheet below (see Pickers); typing filters, arrows move, Enter chooses, Escape closes and returns focus. Before the width is known the trigger renders disabled and busy.
- **Replaces:** `combobox` (K2).

#### `RadioGroup`, `Radio`, `RadioOption`
- **Import:** `@auction/ui/lax/radio-group` and `@auction/ui/lax/radio-option` (not in the barrel)
- **Props:** `layout` (`vertical` · `horizontal`), `invalid`; `RadioOption`: `label`, `description`.
- **A11y:** one tab stop, arrow keys move the choice; named by its `Field` label (or give `aria-label`); `aria-invalid` and `aria-required` from the field. The whole row is the 44px target at client density. A disabled option reads in the muted colour, never faded.
- **Replaces:** `radio-group`.

#### `RadioCardGroup`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/radio-card-group`
- **Props:** `legend`, `hideLegend`, `value`, `onValueChange`, `options` (`value`, `label`, `description`, `meta`, `disabled`, `id`), `error`, `disabled`, `inputRef`, `optionClassName`.
- **States:** chosen card has a 2px ink edge (reads without colour); `error` is shown under the cards and announced.
- **Replaces:** `radio-card-group` (K2).

#### `PresetCards`
- **Import:** `@auction/ui/lax`
- **Props:** `value`, `onValueChange`, `options` (`label`, `description`, `tag`, `disabledReason`), `label`, `columns`, `compact`, `checkedRef`.
- **A11y:** a radio group; choice follows focus; a disabled card says why.

#### `Checkbox`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/checkbox`
- **Props:** Radix checkbox props; `checked="indeterminate"` draws a dash. 16px staff, 20px client. The box is not the touch target: put it in a 44px row or label.
- **Replaces:** `checkbox`.

#### `Switch`, `ToggleRow`
- **Import:** `@auction/ui/lax` (or their subpaths)
- **`Switch`:** ink when on, control edge when off; 32×20 staff, 40×24 client. `lockedReason` holds it on: focusable but inert, lock in the thumb, "On. reason" as its description and in a tooltip.
- **`ToggleRow`:** a setting as a row (label, description, switch), at least 64px tall. Props: `label`, `description`, `checked`, `onCheckedChange`, `disabled`, `lockedReason`, `saving` (switch keeps its new position and shows a spinner), `error` (replaces the description and is announced).

#### `DateInput`, `TimeInput`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/date-input`
- **`DateInput`:** typed as text (`2026-10-24`, `24/10/2026`, `24 Oct 2026`), tidied to "24 Oct 2026" on blur, with a calendar (popover ≥ `md`, bottom sheet below). `value` is `YYYY-MM-DD` or null; `min`, `max`, `noCalendar` (dates typed from a document, such as a date of birth).
- **`TimeInput`:** 24-hour, typed ("14:05", "1405", "9"), tidied to `HH:mm`. Give it a "24-hour" hint.
- **Neither knows a time zone:** a form that schedules a moment states its zone beside the fields and combines them itself.
- **Replaces:** `date-picker`, `time-picker`, `date-time-picker` (K2).

#### `Slider`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/slider`
- **Props:** Radix slider props plus `thumbLabel` (one per thumb for a range), `getValueText` ("£1,200"), `invalid`.
- **A11y:** arrows, Home/End, Page Up/Down; 44px row; a larger invisible target round each 20px thumb. No text entry: pair it with a field when the exact figure matters.
- **Replaces:** `slider` (K2).

#### `ErrorSummary`, `useFormErrors`, `formShowsSummary`
See [Forms and the error summary rule](#forms-and-the-error-summary-rule).

### 3.4 Overlays

All overlays sit on the overlay layer behind a `Scrim` (click to close), trap focus, close on Escape
and return focus to what opened them (`useReturnFocus`, with an optional fallback when that control
is gone). Motion: `data-lax-motion` drives one set of keyframes in [`motion.css`](../../packages/ui/src/lax/motion.css):
`float` (menus, popovers: fade and scale from 0.97, 4px from the trigger), `tip`, `scrim`, `tabpanel`, `dialog`
(rises 8px from 0.98), `sheet` (slides from its edge). Staff pages fade only, at staff timings.
Reduced motion: fade only, or instant on staff pages.

#### `Dialog`, `DialogClose`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/dialog`
- **Use for:** a focused task over the page. **Not for:** a record beside its list (`DrawerPanel`), navigation (`Drawer`), a destructive confirm (`ConfirmDialog`).
- **Props:** `open`, `onOpenChange`, `title`, `description`, `children`, `footer` (Cancel then the one primary), `footerLayout` (`row` · `stacked`: primary on top at full width on a phone), `placement` (`center` · `side` 400px sheet on the right for filters), `wide`, `size` (`default` 520 · `wide` 640 · `xl` 768 · `2xl` 1024), `bleed` (children fill edge to edge, title read aloud only), `initialFocusRef`, `returnFocusFallback`.
- **Layout:** phone first, a bottom sheet inset by the 16px gutter with a grab handle; from 768px a 12px-radius dialog. Title and footer stay put while a tall body scrolls; the scrolling body is a tab stop.
- **Replaces:** `dialog`.

#### `ConfirmDialog`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/confirm-dialog`
- **Use for:** destructive or high-impact actions. Props: `title`, `body` (a string becomes the description; richer content scrolls), `confirmLabel`, `cancelLabel`, `tone` (`danger` → danger button · `warning` → primary · `info` → secondary), `loading`, `loadingLabel` ("Working…"), `onConfirm`.
- **Focus:** if the opener is gone (a deleted row), focus goes to the main landmark.

#### `DenseDialog`
- **Import:** `@auction/ui/lax/dialog-dense`
- **Use for:** staff tools. Centred at every width (never a bottom sheet), no Close button (Cancel and Escape close it), `size` `sm` 440 · `md` 560 · `lg` 960.

#### `FullScreenDialog`
- **Import:** `@auction/ui/lax/full-screen-dialog` only
- **Use for:** the artwork viewer: the whole screen on the canvas colour, no dimmer or header. The content brings its own `DialogClose`; `title` and `description` are read aloud only.

#### `Drawer`, `DrawerTitle`, `DrawerDescription`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/drawer`
- **Use for:** a full-height panel from an edge at every width: a navigation menu or a panel of options; or a bottom sheet.
- **Props:** `side` (`left` · `right` default · `bottom` full-width sheet, 85dvh), `trigger` (gets `aria-controls`, `aria-expanded`, `aria-haspopup="dialog"`), `header` (must hold a `DrawerTitle`), `children`, `footer`, `showClose`, `closeLabel`, `contentId`, `labelledBy`, `describedBy` (`null` for none), `widthClassName`, `className`, `overlayClassName`.
- **Layout:** the whole drawer scrolls; the footer sits at the bottom. Every side (`left`, `right`, `bottom`) carries `data-lenis-prevent`, so smooth scrolling does not capture the wheel or touch inside it. `DrawerPanel` marks its scrolling body the same way.
- **Replaces:** `sheet`, `bottom-sheet` (`side="bottom"`).

#### `DrawerPanel`
- **Import:** `@auction/ui/lax/drawer-panel` (not in the barrel)
- **Use for:** a record beside its list: from the right at 480px (`lg` 640px), full width on a phone.
- **Props:** `title`, `description`, `status`, `actions`, `detail`, `children` (scrolling body), `footer` (primary last), `size`, `bodyLabel`, `closeLabel`, `modal` (`false`: no scrim or trap, for a panel docked beside its list), `actionsFirst`, `contentProps`, `actionsProps`, `footerProps`.
- **Focus:** starts on the title, so no ring shows on a header button until Tab.

#### `Popover`, `PopoverTrigger`, `PopoverContent`, `PopoverAnchor`, `PopoverClose`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/popover`
- **Use for:** a small raised panel anchored to a button (an explainer, a switcher, a picker). **Not** a menu (commands → `Menu`) and **not** a dialog (blocks the page → `Dialog`).
- **Props:** Radix content props; defaults `align="center"`, `sideOffset={6}`, `collisionPadding={16}`; 288px wide, never wider than the screen less 16px gutters.
- **A11y:** non-modal; focus moves in on opening, Escape or an outside click closes, focus returns. Give `PopoverContent` an `aria-label` or `aria-labelledby`.
- **Replaces:** `popover` (K2).

#### `Menu`, `MenuTrigger`, `MenuContent`, `MenuItem`, `MenuCheckboxItem`, `MenuRadioGroup`, `MenuRadioItem`, `MenuLabel`, `MenuNote`, `MenuSeparator`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/menu`
- **Use for:** a list of commands or a choice in a menu. Items 32px staff, 36px client.
- **`MenuItem` props:** `tone` (`default` · `danger`: red, last, after a separator), `shortcut`, `disabledReason` (disables and shows the reason under the label).
- **`MenuNote`:** muted reason for a group of disabled items; items point to it with `aria-describedby`.
- **A11y:** non-modal (the page is never hidden from assistive tech); arrows move, Escape closes and returns focus.
- **Replaces:** `dropdown-menu`.

#### `Tooltip`, `TooltipProvider`, `ReasonTooltip`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/tooltip`
- **Use for:** a short label for an icon-only button. Never essential content. Props: `label`, `side`, `shortcut`, `multiline` (wraps at 320px).
- **`TooltipProvider`:** the shell provides it once (400ms open delay); tests and previews wrap in it.
- **`ReasonTooltip`:** why a control is unavailable; brings its own provider (used by `Button disabledReason` and `Switch lockedReason`).
- **Motion:** 120ms fade (`--lax-motion-fade`), instant between tooltips.
- **Replaces:** `tooltip`.

#### `SearchPalette`, `useSearchPaletteShortcut`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/search-palette`
- **Use for:** search across the account from ⌘K, `/` or the bar field. Props: `open`, `onOpenChange`, `query`, `onQueryChange`, `placeholder`, `groups` (`PaletteGroup[]` of `PaletteItem`: `meta`, `media`, `shortcut`), `status` (`ready` · `loading` · `error`), `emptyState`, `scopeNote`.
- **A11y:** WAI-ARIA combobox with a grouped listbox and `aria-activedescendant`; Escape returns focus. Full screen with a back button on a phone. The hook opens it on ⌘K (Ctrl K) anywhere and `/` outside a field.
- **States:** built-in copy for error, no results and before typing.

#### `KeyboardShortcutsDialog`, `Kbd`, `ShortcutKeys`
- **Import:** `@auction/ui/lax`
- **`KeyboardShortcutsDialog`:** the `?` list. Props: `open`, `onOpenChange`, `groups` (`{ id, label, items: { id, label, keys[] } }`), `note`. Groups side by side from 768px.
- **`Kbd`** draws a key cap; **`ShortcutKeys`** renders kit syntax (`"mod+k"`, `"g h"`) as caps (⌘ on a Mac, Ctrl elsewhere).

#### `ExportSheet`, `FilterSheet`
`ExportSheet` (`@auction/ui/lax`): one export sheet for every list: this view or everything, optional
period, format as `PresetCards`, one Export action; follows the list's filters by default. Props:
`subject`, `viewCount`, `formats`, `defaultFormat`, `period`, `note`, `onExport`. `FilterSheet`: see
List toolbar.

### 3.5 Feedback

#### `Notice`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/notice`
- **Use for:** a short message about the page or record, above the work it concerns (why something cannot be done yet, the record changed elsewhere).
- **Props:** `tone` (`info` · `success` · `warning` · `danger`), `title`, `titleAs` (`p` · `h2` · `h3` · `h4`), `children` (one line of detail), `actions` (one or two), `alert` (announce at once), `quiet` (`role="note"`, for text that follows typing).
- **A11y:** `role="status"` by default, `role="alert"` with `alert`. Each tone has its own icon.
- **Density:** staff notices are tinted with a tinted edge; client `info` is calm (surface, hairline, blue icon) and the others keep their tint without an edge.
- **Replaces:** `alert`; hand-written `role="alert"`/`role="status"` blocks.

#### `NoticeLive` (and its `Notice`)
- **Import:** `@auction/ui/lax/notice-live` only
- **Use for:** feedback that appears after an action (saved, copied, failed). `NoticeLive` is an always-mounted, empty live region (`assertive` for a failure the person must act on); put a `Notice inLiveRegion` inside. This module's `Notice` adds the `neutral` tone. `reserveSpace` keeps one line of height while the region is empty, so a message that arrives does not push the controls below it down (a dialog's status line); off, the empty region takes no space.

#### `BusyButton`
- **Import:** `@auction/ui/lax/busy-button` only (not the barrel; `Button` stays as small as it was)
- **Use for:** a trigger that is busy because it is open or working (a Popover or Dialog trigger, an account switch) and whose click must still reach `onClick`. `Button loading` swallows the press; `BusyButton busy` does not. Props: every `Button` prop except `loading`, plus `busy` (the busy mark replaces the icon, `aria-busy`, `data-busy`).

#### `NoticeBanner`
- **Import:** `@auction/ui/lax/notice-banner` only
- **Use for:** a state that holds across the whole page (an impersonation bar, a suspension): a full-width solid bar with no radius or edge. Props: `tone` (`info` · `success` · `warning` · `danger`), `title`, `titleAs`, `children`, `actions`, `alert`. The ink fill for every tone but `danger` (the red solid); the icon takes the tone's colour. Put one or two buttons or links in `actions`; they inherit the bar's text colour. A kit `Button` or `ButtonLink` works only with colours set for the bar (its default fill matches the ink): on the red bar the impersonation bar passes a light fill with red text for the primary action and `variant="link"` in the on-danger colour for the other. The bar sets `--lax-focus` to its own on-colour (on-danger, on-ink), so the focus ring stays at 3:1 or more (white on `#b42318` is about 6.5:1, on `#c13a2e` about 5.3:1).
- **Replaces:** hand-built full-width bars.

#### `BusyMark`
- **Import:** `@auction/ui/lax/busy-mark`
- **Use for:** a status icon that says "working" ("Checking…", "Saving…"), in place of a hand-made `animate-spin` or `Loader2`. It is the glyph `BusyButton` shows. Decorative (`aria-hidden`): put the words beside it. It stops turning under reduced motion but stays drawn. Takes `className` (default `size-4`).
- **Not for:** a page or list loading state (`PageSkeleton`, `Skeleton`).

#### `AccessDeniedState`
- **Import:** `@auction/ui/lax/access-denied-state`
- **Use for:** the page a person reaches without the right to open it. The older `access-denied-state` with the same props (`page`, `openedBy`, `reason`, `actions`, `footnote`, `size`, `headingLevel`) and copy ("You don't have access to Payouts", "Owners and finance can open it. Ask one of them if you need something here."); also exports `accessDeniedTitle` and `accessDeniedLine`.
- **Replaces:** `@auction/ui/components/access-denied-state`.

#### `readLaxColour`
- **Import:** `@auction/ui/lax/read-colour`
- **Use for:** a kit colour as a `#rrggbb` literal where CSS cannot go: a canvas, a print window, a QR code, Stripe. `readLaxColour("fg", "#181a1a")`: the token is the name after `--lax-`; the browser resolves it in the current scheme; on the server, or for a missing or translucent token, the fallback comes back. Read it when drawing, not at import.
- **Stripe:** `stripeVariables(scheme, readLaxColour)` from `@auction/branding/stripe-appearance` builds Stripe's `appearance.variables` from the kit with the lax system's literals as fallbacks. Its own subpath; no page loads it by accident.

#### `DismissibleNotice`
- **Import:** `@auction/ui/lax/dismissible-notice` only
- **Use for:** a notice the person has read and does not need again (a tip, a result), never one that blocks the work. Props: `Notice` props plus `onDismiss`, `dismissLabel`. Focus moves to the next control on dismiss. Give it a new `key` to show it again.

#### `notify`, `createNotify`, `Toaster`
- **Import:** `notify` from `@auction/ui/lax/notify` (products that mount a `Toaster` up front: staff tools, lax account); `createNotify` from `@auction/ui/lax/notify-core` (lax bid, which loads the toast library on the first toast); `Toaster` from `@auction/ui/lax`.
- **Copy rule:** name the object and say what happened, sentence case, no full stop ("Order LAX-10432 marked packed", "Couldn't save the lot"). A failure the person must act on belongs on the page, not in a toast. At most one button: "Undo" or "Try again".
- **Durations:** 5s (`TOAST_DURATION_MS`), 10s with a button (`UNDO_TOAST_DURATION_MS`), paused while hovered. An error stays until closed. Pass `id` for anything that repeats.
- **`Toaster` props:** `density`, `offset`, `mobileOffset` (lift above a phone tab bar).
- **Motion:** rises 8px and fades, 200 in / 140 out; staff toasts do not rise.

#### `Skeleton`, `PageSkeleton`
- **Import:** `Skeleton` from `@auction/ui/lax`; `PageSkeleton` from `@auction/ui/lax/page-skeleton` only.
- **`PageSkeleton`:** what a page looks like while it loads, at final size. Props: `variant` (`grid` · `table` · `detail` · `split` · `dashboard`), `label` ("Loading artworks"), `toolbar`, `baseColumns` (1 · 2), or `children` for the page's own shape. One busy status; placeholders are hidden from assistive tech.
- **Motion:** hidden for 150ms, then fades in and pulses opacity every 1.6s; static under reduced motion. No shimmer.
- **Every `loading.tsx` reaches `PageSkeleton`** (staff skeletons count in admin) — a ratchet finding.
- **Staff skeletons** (`@auction/staff-ui`, for LAX Admin `loading.tsx`; each draws the page's real title):
  - `ListPageSkeleton({ title, description?, columns, action?, footnote?, metrics?, views?, toolbar?, density? })` — a list page. `columns` are header strings or `{ header, width?, numeric?, hideBelow?, headerHidden? }`, so the header row has the real widths and alignment. `action` draws a placeholder for the primary action beside the title; `footnote` a line under the table (`true` for a bar, or the page's sentence). `toolbar` (default `true`) draws the search and filter row; pass `false` for a plain table such as the Framing catalogue (`views` then has nothing to sit in). `density` (`comfortable` default · `compact`) is `DataTable`'s, so rows are already the final height. `description` shows under the title.
  - `SectionsPageSkeleton({ title, description?, sections })` — a page of stacked section cards. Each section takes `SectionSkeleton`'s own props (`title`, `rows`, `body`, `description`, `action`, `status`, `footer`, `footnote`, `stackBelowMd`, `variant`). `body` is `facts` (default), `table`, `list`, `choice`, `picker` (combobox bar beside a dashed drop zone) or `orderedList` (bordered reorderable rows, with `footer` for the add control and save button). `variant="plain"` draws the bordered, padded card with no header divider that editors owning their markup use. `description` as a string is drawn as text so it wraps as the real one does.
  - `DetailPageSkeleton`, `FormPageSkeleton` — a record page; a page of one form.
- **Replaces:** `skeleton`, `page-skeleton`; spinners and "Loading…" text.

#### `EmptyState`, `EmptyStateWithAction`
- **Import:** `EmptyState` from `@auction/ui/lax` or `/empty-state`; `EmptyStateWithAction` from `@auction/ui/lax/empty-state-action` only.
- **Props:** `illustration` (`easel` · `frame` · `gavel` · `parcel` · `ledger` · `plinth` · `search` · `lock` · `ticket` · `askew`), `title`, `description` (what and why, then what to do), `actions`, `control` (e.g. a search field), `whileYouWait`, `plate`, `layout` (`inline` · `page` 5/7 grid with the page's h1), `size` (`default` · `compact`), `variant` (`empty` · `error`: askew drawing, announced), `headingLevel`.
- **`EmptyStateWithAction`:** adds `action` (`{ label, icon?, href | onClick }`) and `context` (`page` → primary button · `section` → secondary, because the page header already has the primary).
- **Replaces:** bare "No … yet" paragraphs and icon-only empty states (empty-state guardrail).

#### `RouteErrorState`, `GlobalErrorPage`, error copy
- **Import:** `@auction/ui/lax` or their subpaths
- **`RouteErrorState`:** for a route's `error.tsx`. Props: `error` (its digest becomes "Reference …"), `reset` ("Try again"), `product`, `report`, `homeHref`, `homeLabel`, `Link`, `title`, `description`.
- **`GlobalErrorPage`:** for `app/global-error.tsx`; self-styled because the root layout is gone. Props: `product`, `reset`, `homeHref`, `description`, `htmlClassName` (font variables; import the fonts in that file), `scheme`.
- **Copy:** `ERROR_STATE_COPY` (`error`, `notFound`, `unavailable`, `retry`), `TRY_AGAIN_IN_A_MOMENT`, `errorPageDescription`, `errorReferenceLine`, `homePageLinkLabel` (CSW-48).
- **Replaces:** `access-denied-state` (with staff `AccessDeniedState`).

#### `ProgressBar`, `Meter`
- **Import:** `@auction/ui/lax`
- **`ProgressBar`:** how far along (uploads, wizard). Props: `percent` (0–100), `label` (omit only when progress is stated in words beside it), `valueNow`, `valueMax`, `valueText`, `className`, `fillClassName`, `tone`. Motion: the fill slides with `transform` over the enter token; still under reduced motion.
- **`Meter`:** how much of a limit is used. Props: `value` (0–100), `label` ("£8,000 of £25,000 used"). Warning colour from 80%, danger when full; the label says it in words.
- **Replaces:** `progress`, `upload-progress`.

### 3.6 Data display

#### `StatusBadge`, `MappedStatusBadge`, `defineStatusMap`, `humanizeStatus`
- **Import:** `@auction/ui/lax/status-badge` (client and marketing code must use this path; design-cleanup guardrail), or the barrel.
- **Props:** `tone` (`neutral` · `info` · `accepted` · `success` · `warning` · `danger` · `live`), `shape` (`ring` not started · `dot` in progress · `check` done · `alert` blocked; each tone has a default), `live` (pulsing live dot), `icon` (a kind, not a state), `onImage` (opaque surface over a picture), `truncate` (one line that shrinks to its parent and ends in an ellipsis; the full label shows in the kit tooltip on hover and keyboard focus, and the badge becomes focusable), `label` (the tooltip text in `truncate` mode; needed when children are not plain text).
- **Rules:** 20px, 12/16 sentence case; it wraps its cell by default (the label is the meaning); the caller's status map writes the label (`defineStatusMap`); never colour alone.
- **Replaces:** `badge`, `status-badge`, `dot-status-pill`, `live-badge`, `lot-auction-type-pill`, hand-rolled pills.
- **Dot-pill preset:** `@auction/ui/lax/status-presets` (also the barrel and `@auction/ui/lax/helpers`). `DOT_PILL_STATUSES` maps the old pill's tones to a presentation: `live` (live tone, pulsing dot) · `sold` (success, check) · `public` (info, dot) · `pending`, `draft` (info, ring) · `warning` (alert) · `critical` (danger, alert) · `neutral` (ring) · `info` (dot) · `success` (check) · `accent` (info, dot). `presentDotPill(tone)` is the `defineStatusMap` over it; `dotPillStatus(tone, label)` keeps a tone's colour and cue with your words. Use it with `MappedStatusBadge`.

#### `Count`, `formatCount`
- **Import:** `@auction/ui/lax` (`Count` also `@auction/ui/lax/count-badge`)
- **`Count`:** a number beside a label; it shows compact counts through `formatCount` (use `formatExactCount` where exact numbers must show). Props: `value`, `tone` (`neutral` · `attention`: ink fill for work waiting), `label` (read after the number: "3 waiting").
- **Not a number:** `formatCount` and `formatExactCount` return an em dash ("—") for `NaN`, `Infinity`, `-Infinity` and any value that is not a number, never "NaN" or the infinity sign.
- **Replaces:** `count-pill`.

#### `Countdown`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/countdown`; the wording rules (`formatCountdown`, `COUNTDOWN_DATE_BEYOND_MS`, `countdownNextChangeMs`) are plain values in `@auction/ui/lax/helpers`, so server code can use them.
- **Use for:** the time left to a close. Beyond a week it shows the date ("Fri 27 Nov, 20:19 GMT"); inside a week it counts down ("2d 5h", "5h 12m"), with seconds only in the final hour. It reads the tab's server-aligned clock and wakes only when its text changes.
- **Props:** `end` (a `Date`), `format` (`(msLeft, end) => string`, your own wording; the date beyond a week is then yours too), `zone` (London by default), `endedLabel` ("Ended"), `endedAnnouncement`, `placeholder` (server render and first paint, "…"), `announce` (polite live region, at most once a minute; set false where something else announces it), `announceBeyondWeek` (off: a date is not a clock), `announcePrefix` ("Time remaining:"), `soonThresholdSec` (300), `imminentThresholdSec` (10), `round` (`up` default · `down`), `tickMs` (redraw on a fixed grid), `onUrgencyChange`, `variant` (`default` · `display` for a hero), `appearance` (`lax` default · `legacy`, for the older `components/ui/countdown` only), `className`.
- **States:** counting; `data-urgency` `normal` → `soon` → `imminent` (`soon` and `imminent` turn the text red); ended (calm, shows `endedLabel`).
- **A11y:** the visible text is hidden from assistive tech while the live region speaks; the digits never animate.
- **Replaces:** `countdown` (it already delegates to this component).

#### `MarkerChip`
- **Import:** `@auction/ui/lax/marker-chip`
- **Use for:** where something happens ("Bidding on ATG"). Outlined, neutral, never a status colour. `outbound` draws a decorative arrow.

#### `MetricCell`, `MetricCellSkeleton`, `MetricDelta`, `Sparkline`
- **Import:** `@auction/ui/lax`
- **Use for:** one number in a metric strip, a record's stat grid or the client's "At a glance".
- **`item` props:** `label`, `value` (already formatted in full, "£1,250.00", never "£1.2k"; null shows "—"), `emptyText`, `icon`, `tone` (`neutral` · `positive` · `attention` · `critical`: icon, top bar, spoken for attention/critical), `comparison` (`text`, `direction`, `tone`, `basis`), `trend` (real data only), `trendLabel`, `href` (whole cell links to the list), `hint`, `hintTone` (`neutral` · `positive` · `negative` · `warning`). Cell props: `Link`, `size` (`default` · `display` for the staff Overview strip).
- **Rules:** the sparkline is ink; tone shows on the chip, icon and top bar. Narrow cells stack the chip and drop the chart; the figure is never shortened.
- **Replaces:** `kpi-tile` (`stat-strip` → staff `MetricStrip`).
- **Adapter (staff):** `metricCellFromKpiTile(tile)` from `@auction/staff-ui` turns a KPI builder's tile fields (`id`, `label` as text, `value`, `delta` or `deltaDirection` + `deltaPercent`, `deltaTone`, `compareHint`, `anomaly`, `trend`, `icon`, `semanticTone`, `href`) into a `MetricCellItem`: the delta becomes the change chip (a `delta` text wins over `deltaDirection` + `deltaPercent`, as in the tile; a direction with no percent keeps the arrow alone; `compareHint` is its basis, or the hint when there is no change), `anomaly` a warning hint (as the tile shows it, a warning callout and not a failure), `warning`/`danger` become `attention`/`critical`. `trendSlot`, `trendTone`, `variant`, `text`, `emphasize` and `clickable` have no cell equivalent and are dropped.

#### `DashboardEyebrow`
- **Import:** `@auction/ui/lax/dashboard-eyebrow` only
- **Use for:** the line above a dashboard `h1`: "Wednesday 9 December", the London day. Pass `date` computed once per request on the server; never `new Date()` in a client file.

#### `FileAttachment`
- **Import:** `@auction/ui/lax`
- **Use for:** a file sent with a message or kept on a record: tile (thumbnail or PDF icon), name opening in a new tab, type and size, download. Props: `name`, `href`, `kind` (`image` · `pdf`), `size`, `note`, `thumbnailUrl`.

### 3.7 Navigation

| Need | Use |
|---|---|
| Record sections or list views, each a URL | `TabNav` (`overflow`: `menu` folds into "More" · `scroll`) |
| The same, generic | `OverflowTabs` (current tab always stays visible) |
| Pages inside one record tab | `SecondaryTabNav` (selected fill, not underline; 2–3 items) |
| Peer content switched on one page, no URL change | `Tabs` (from `tab-panels`) |
| 2–4 short options that change a view setting | `SegmentedControl` |
| The same, but each choice navigates | `SegmentedLinks` |
| Filters on public pages | `FilterChip`, `FilterChipLink`, `RemovableFilterChip` |
| A client list's controls | `ListToolbar` and its parts |

#### `TabNav`, `OverflowTabs`, `SecondaryTabNav`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/tab-nav`
- **Item (`TabNavItem`):** `id`, `label`, `href`, `count`, `countTone`, `countLabel`, `currentKind` (`page` · `true` for in-page sections), `onClick`.
- **A11y:** real links; the current one has `aria-current`. Sentence case, ink underline under the current tab.
- **Motion:** the underline moves at once.

#### `Tabs` (panels)
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/tab-panels`
- **Props:** `items` (`TabPanelItem`: `id`, `label`, `detail`, `name`, `panel`), `value`, `onValueChange`, `label`, `trailing` (a link that stays in view), `barClassName`.
- **A11y:** tablist with roving focus (arrows, Home, End); every panel is rendered in one cell (no height jump); inactive panels are inert and hidden.

#### `SegmentedControl`, `SegmentedLinks`
- **Import:** `@auction/ui/lax`
- **`SegmentedControl`:** `value`, `onValueChange`, `options` (`value`, `label`, `icon`, `iconOnly` still needs `label`), `size`, `disabled`. Sunken track, 44px on touch.
- **`SegmentedLinks`:** `items` (`id`, `label`, `href`, `count`, `countLabel`, `leading`), `activeId`, `label`, `Link`, `size`, `scroll`. Current is `aria-current="page"`; scrolls sideways when it does not fit.

#### `FilterChip`, `FilterChipLink`, `RemovableFilterChip`, `filterChipClass`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/filter-chip`
- **Forms:** `FilterChip` is a button (toggle with `selected` → `aria-pressed`, `menu` opens a menu, `pending` while applying); `FilterChipLink` navigates (`selected` → `aria-current="page"`; unavailable is plain text, not a link); `RemovableFilterChip` is an applied filter with an X ("Remove Paintings"); `layout="row"` for filter sheets.
- **States:** rest (strong hairline), hover overlay, selected (ink edge, selected overlay, semibold), unavailable (dashed edge, quiet text, never faded).
- **Size:** 36px under a mouse, 44px under a finger.

#### `ListToolbar`, `ListSearch`, `FilterButton`, `FilterSheet`, `SortMenu`, `SortButton`, `FilterChips`, `ShowingCount`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/list-toolbar` (`SortButton` from `/sort-button`)
- **Order:** tabs, then search with Filter and Sort, then applied filters as chips, then "Showing n of m" under the list. On a phone tabs scroll, search takes a row, Filter and Sort share the next.
- **`ListSearch`:** clear button once there is text; `placeholder` names what is searched.
- **`FilterSheet`:** right from 768px, bottom on a phone; "Show results (n)" applies and closes. Props: `resultCount`, `onApply`, `onClear`.
- **`FilterChips`:** removing a chip moves focus to the next, then to "Reset all".
- **`SortMenu`:** `options`, `value`, `onValueChange`, `busy`, `defaultOpen`, `autoFocus`.
- **`ShowingCount`:** `shown`, `total`, `onShowMore`, `loading`.
- **Replaces:** `filter-row`.

#### `Stepper`, `StepperProgress`, `StepperNav`, `StepperContext`
- **Import:** `Stepper` and `StepperProgress` from `@auction/ui/lax` or `@auction/ui/lax/stepper`; `StepperNav` and `StepperContext` from `@auction/ui/lax` or `@auction/ui/lax/stepper-nav`.
- **Use for:** a multi-step flow (sell, onboarding). A sequence, not tabs: use `Tabs` for peer content.
- **`Stepper`:** a numbered list, across from 40rem and stacked below. Props: `steps` (`{ id, label, hint? }`), `currentIndex` (0-based, -1 when none has started), `maxReachableIndex` (default every step), `completedStepIds` (marks done by id instead of "before the current one"), `onStepClick` (makes each reachable step a button; without it the steps are plain text), `navigationDisabled` (blocks every jump while a step is validated), `label` ("Steps"), `className`.
- **`StepperProgress`:** "Step 2 of 5 · Photos" with a thin bar that already counts the first step. Props: `steps`, `currentIndex`, `showUpNext`, `actions` ("Save and finish later"), `label` ("Progress"), `className`.
- **`StepperNav`:** Back and Continue. Props: `onBack`, `onNext`, `isFirst` (hides Back), `nextStepLabel` (the button reads "Continue to {step}"), `backLabel`, `submit` (replaces Continue on the last step), `status`, `pending`, `sticky` (sticks above the keyboard and home indicator), `className`.
- **`StepperContext`:** the note at the top of a flow. Props: `children` (one line on what the flow is), `status` (autosave, announced politely), `statusTone` (`default` · `error`), `className`.
- **States:** each step is done (check), current or upcoming; an unreachable step is `aria-disabled` and dimmed.
- **A11y:** `Stepper` is a navigation landmark with an ordered list; the current step has `aria-current="step"`; a done step adds "(completed)" for screen readers. `StepperProgress` is a labelled group, not a landmark; its text carries the meaning and the bar is decoration.
- **Replaces:** `wizard-progress`, `wizard-nav`, `wizard-context-strip` (moving them is ongoing, §6).

#### `Pagination`, `paginationItems`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/pagination`
- **Use for:** page links for a long list. For "Showing n of m" with a show-more button use `ShowingCount`.
- **Props:** `page` (1-based), `pageCount` (renders nothing at 1 or fewer), `hrefFor` (each page's URL, or `null`; pages are real links so they can be opened and crawled), `onPageChange` (without `hrefFor`: pages are buttons), `linkComponent` (the router's link; a plain anchor by default), `siblings` (pages either side of the current one, default 1), `formatPage` ("01" for the marketing pages), `previousLabel`, `nextLabel`, `label` ("Pagination"; name it, for example "Sales pages"), `className`.
- **`paginationItems(page, pageCount, siblings)`:** the slots to draw: the first, last and current page and their siblings, with `"gap"` wherever pages are left out (a gap never stands for a single page).
- **States:** current, link or button, disabled previous or next (a real `<button disabled>`, never a link to nothing).
- **A11y:** a navigation landmark; the current page has `aria-current="page"` and never a click handler; numbered links carry "Page n". On a phone the numbers between the first, current and last page and the Previous and Next labels are hidden so the row fits 44px targets.
- **Replaces:** `marketing-pagination` (moving it is ongoing, §6).

### 3.8 Media

The kit has no image component. What exists:

- **`MediaPlaceholder`** — the hatched stand-in for a picture that is missing or still loading.
- **`LaxIllustration`** — the line drawings `EmptyState` uses.
- **`RecordRowMedia`** — the 48px row thumbnail with an inner hairline (§3.1).
- **`.lax-image-fade`** ([`image-fade.css`](../../packages/ui/src/lax/image-fade.css)) — only a `loading="lazy"` image is held back and fades in over `--lax-motion-enter`; first-screen images are never hidden (protects LCP).
- **Card hover classes** ([`hover-press.css`](../../packages/ui/src/lax/hover-press.css)) — `lax-card`, `lax-card-lift`, `lax-card-zoom`, `lax-card-media`, `lax-card-title`: mouse only (`(hover: hover) and (pointer: fine)`), lift 1px, zoom 1.02, title underline; nothing hidden by hover; staff tint only.
- **`FullScreenDialog`** — the artwork viewer shell (§3.4).
- **`FileAttachment`** — photo thumbnails on files (§3.6).

#### `MediaPlaceholder`
- **Import:** `@auction/marketing-ui/media/media-placeholder`. The labels are at `@auction/marketing-ui/media/media-placeholder-labels` (`PLACEHOLDER_LABELS`, `PLACEHOLDER_LABEL_MIN_WIDTH_PX`, type `PlaceholderLabelKey`). The marketing path is a re-export; the implementation stays in `@auction/ui/components/media-placeholder`.
- **Use for:** a picture that is not there yet (a lot or artist without an image, or an image still loading). Not for an empty list: use `EmptyState`.
- **Props:** `label` (a key from `PLACEHOLDER_LABELS`, such as "Lot artwork"; shown only when the frame is 120px wide or more, still read to assistive tech; never initials or a name), `monogram` (initials for an artist without a portrait; replaces the label), `title` (read as "<title> placeholder" when there is no label), `accessibleName` (read exactly as given, for a state staff need to hear, such as "No picture yet"), `decorative` (hidden from assistive tech, for a placeholder beside text that already names the thing), `tone` (`light` · `dark` · `auto`; `dark` stays dark whatever the page theme, for an image viewer), `aspect` (`[width, height]`), `fill` (fills the nearest relative parent; the default when there is no `aspect`), `shape` (`rect` · `circle`), `loading`, `className`.
- **A11y:** exposed with its accessible name unless `decorative`.

#### `LaxIllustration`
- **Import:** `@auction/ui/lax` or `@auction/ui/lax/illustration` (`LAX_ILLUSTRATION_NAMES` and the types `LaxIllustrationName`, `LaxIllustrationProps`, `LaxIllustrationSize` too). The drawings live in `packages/ui/src/lax/illustration.tsx`; the older path `@auction/ui/components/lax-illustration` is a deprecated re-export of it and still works.
- **Use for:** a drawing in a state the kit does not already draw (`EmptyState` takes `illustration` for the usual cases).
- **Props:** `name` (`frame` · `easel` · `plinth` · `gavel` · `parcel` · `ledger` · `search` · `lock` · `ticket` · `askew`), `size` (`page` · `panel` default · `compact`), `className`, and any other SVG props.
- **A11y:** decorative and hidden from assistive tech; the state's title carries the meaning.
- **Motion:** fades up once on first paint; still under reduced motion.
- **Wrappers:** `resolveStatusIllustration` maps older names for lax shop and lax art wrappers.

---

## 4. Patterns

### Forms and the error summary rule

The rule ([`form-errors-rule.ts`](../../packages/ui/src/lax/form-errors-rule.ts), [`use-form-errors.ts`](../../packages/ui/src/lax/use-form-errors.ts)):

- **One field that can error:** the message under the field only. No summary.
- **Two or more** (`SUMMARY_MIN_FIELDS = 2`): the `ErrorSummary` at the top **and** the inline errors. Messages match word for word.

```tsx
const { summaryOf } = useFormErrors({ fieldCount: 3 });

<ErrorSummary errors={summaryOf(errors)} focusKey={submitCount} />
<FieldRow>
  <Field label="First name" error={errors.firstName}>
    <TextInput />
  </Field>
  …
</FieldRow>
```

- `ErrorSummary` takes `errors` (`{ fieldId, message }[]`), `title` ("There is a problem"), `focusKey`. Keep it mounted: it renders nothing without errors. Focus moves to it once per failed submit (when `focusKey` changes; `0` means not submitted yet), never while errors clear. Each line focuses its field and scrolls its label into view.
- Mark optional fields with `Field optional`; never type "(optional)" or use asterisks.
- Fields side by side go in `FieldRow`.
- Text fields keep the kit size step (no local `text-sm` on phones: field-text-size guardrail, CSW-2).
- **One field that can error:** pass `singleFieldId` to `useFormErrors` and call its `fail()` once per failed submit (it also counts the submit: give `failedSubmits` to `ErrorSummary focusKey`). With one field the summary is hidden, so `fail()` moves focus to that field, and `announce` is true when the field already had focus: pass it to the field so its error is a live region. With two or more fields the hook behaves as before and the summary takes focus. Work out the count and the id from the form's own rules (lax shop: `checkoutErrorFields`), never by hand.
- Inside a client-density shell (lax shop sets it in its root layout) use `ErrorSummary` + `useFormErrors` directly. The other shop forms still on `MarketingFormErrorSummary` move later.
- Staff forms use `FormErrorSummary` from `@auction/staff-ui`; public marketing forms use the marketing-ui wrapper ([adoption plan §2](./lax-bid-kit-adoption-plan.md#2-the-kit-we-are-adopting)).
- Forms built on react-hook-form use the adapter, `useRhfFormErrors`. See below.

#### react-hook-form adapter
- **Import:** `@auction/ui/lax/use-form-errors-rhf` only, not the barrel. It imports react-hook-form types only, so forms that do not use it pay nothing.
- **`useRhfFormErrors({ errors, fieldNames, fieldId?, fallbackMessage?, formId? })`:** `errors` is `formState.errors`; `fieldNames` lists the fields in page order (nested names such as `items.0.name` are covered by their parent name) and sets both the summary order and the field count; `fieldId` maps a name to its control's DOM id (the name itself by default); `fallbackMessage` is used when RHF holds an error without a message ("Check this field"); `formId` is the form's DOM id, which form-level errors (`errors.root`) link to (without it they show as plain text).
- **Returns:** `items` (every error in page order), `summary` (what to give `ErrorSummary errors`; empty for a one-field form), `messageOf(name)` (what to give `Field error`), plus `showSummary` and `summaryOf` from `useFormErrors`. Use `formState.submitCount` as the summary's `focusKey`.
- **Rule:** a one-field form shows the message inline only; a form with two or more fields shows the summary and the inline errors.
- **Lower level:** `flattenRhfErrors(errors, fallbackMessage?)` turns RHF's nested error object into dotted names with messages; `rhfErrorItems(options)` returns the summary items in page order without the hook.

```tsx
const { formState: { errors, submitCount } } = useForm<Values>();
const form = useRhfFormErrors({ errors, fieldNames: ["firstName", "email"], formId: "contact" });

<ErrorSummary errors={form.summary} focusKey={submitCount} />
<Field label="Email" error={form.messageOf("email")}>…</Field>
```


### Notices vs `NoticeLive` vs toasts

| Situation | Use |
|---|---|
| A standing fact about the page or record (blocked, changed elsewhere) | `Notice` (`role="status"`) |
| A failure the person must act on, rendered with the page | `Notice alert` |
| A result that appears after an action on this page | `NoticeLive` + `Notice inLiveRegion` (`assertive` for a failure) |
| A tip or result the person can close | `DismissibleNotice` |
| Confirmation of an action, possibly reversible | `notify` toast (Undo) |
| A failure the person must act on | On the page, never only a toast |

### Lists and records

- Client lists: `ListToolbar` above, `RecordList` of `RecordRow`s, `ShowingCount` below, `SelectionBar` for bulk actions, `ExportSheet` for exports.
- One inline action per row (`action`); the rest in `menu` (`InlineActionMenu`). `needsYou` brings the clearing action into view on a phone.
- Figures use `figures`, right-aligned with tabular digits; `aligned` lines up columns.
- Empty list: `EmptyStateWithAction` with `context="section"` when the page header already has the primary.
- Lists and tables do not animate on load, sort or filter ([motion.md](./motion.md#what-moves)).

### Pickers: popover at `md` and up, bottom sheet below

`Combobox` and `DateInput`'s calendar use the internal `ResponsivePicker`
([`responsive-picker.tsx`](../../packages/ui/src/lax/responsive-picker.tsx)): an anchored `Popover`
from `md` (48rem) up and a bottom `Drawer` below, one overlay mounted at a time. Until the width is
known only the trigger renders (disabled, busy); crossing `md` while open closes it. Build new
pickers on these components rather than a new shell.

### Dialogs vs drawers

| Need | Use |
|---|---|
| A focused task, a form, a confirmation (client or shared) | `Dialog` (bottom sheet on a phone) |
| Destructive or high-impact action | `ConfirmDialog` |
| Staff tool dialog | `DenseDialog` |
| Filters | `FilterSheet` (or `Dialog placement="side"`) |
| A record beside its list | `DrawerPanel` (`modal={false}` to keep the list usable) |
| Navigation menu or options panel from an edge | `Drawer` |
| A small panel anchored to a button | `Popover` |
| Commands | `Menu` / `InlineActionMenu` |
| Artwork viewer | `FullScreenDialog` |

### Loading

- Route: `loading.tsx` renders `PageSkeleton` (shaped like the page). No page-level spinners.
- Part of a page: `Skeleton` at the final size; `MetricCellSkeleton`, `SparklineSkeleton`.
- An action: `Button loading` (spinner inside the button, label kept); `ConfirmDialog loading` + `loadingLabel`; `ToggleRow saving`; `FilterChip pending`; `SortMenu busy`; `ShowingCount loading`.
- Long-running toast: `notify.promise`, or `notify.loading` resolved with `success`/`error` on the same `id` ([`notify-core.ts`](../../packages/ui/src/lax/notify-core.ts)).
- Source: [motion.md "Skeletons (MO12)"](./motion.md#what-moves).

### Empty states

- Always `EmptyState` / `EmptyStateWithAction` with an illustration; never a bare "No … yet" paragraph or a small icon.
- One action: `EmptyStateWithAction` decides its emphasis from `context`.
- Whole page: `layout="page"` (h1 unless `headingLevel` says otherwise). In a list: `inline`. Narrow panel: `size="compact"`.
- Something failed: `variant="error"` or `RouteErrorState`, with `ERROR_STATE_COPY`.
- A metric with no data: `emptyText`, never a zero or blank.

### Numbers, money and dates

| Value | Use | Output |
|---|---|---|
| Minor units (pence, cents), exact | `formatMoney(minor, options)` | "£1,250.00", "−£20.00" |
| Major units, exact | `formatMajorMoney(amount, options)` | "£1,250.00" |
| Browsing, filters, estimates (pence are noise) | `formatGbpWhole(pence)` | "£340"; keeps pence when present ("£99.50") |
| A price filter or band | `formatPriceRange({ minPence, maxPence })` | "£500 – £5,000", "From £500", "Up to £5,000" |
| A lot estimate | `formatEstimateRange({ lowPence, highPence, currency })` | "£4,000 – £6,000" |
| Parse typed money | `parsePoundsToPence`, `parsePounds`, `formatPenceAsPounds` | used by `MoneyInput` |
| Money as a machine string (form value, JSON-LD, CSV, API body) | `toDecimalAmount(minor, currency?)` | "1234.50", "-20.00", "1234" for yen; no grouping, no symbol; throws on a non-integer |
| A ratio, zoom or plain decimal | `formatDecimal(value, digits = 2)` | "1.50"; no grouping; an em dash for a non-number |
| A percentage from a ratio | `formatPercent(ratio, digits = 0)` | 0.256 gives "26%", at 1 digit "25.6%" |
| A count | `formatCount(n)` | "1,284"; above 99,999 compact ("312k", "1m") |
| An exact count | `formatExactCount(n)` | en-GB grouped ("1,234,567"), never compact; for exports and where every digit must show |
| Not a number (`NaN`, `Infinity`, a non-number) | `formatCount` / `formatExactCount` | "—" (em dash) |
| Dates and times | `@auction/datetime` | one date style: day before month, three-letter months, 24-hour clock, zone on times a bidder acts on |

- Money imports from `@auction/ui/lib/money`; `formatDecimal` and `formatPercent` from `@auction/ui/lib/number`; `formatCount` and `formatExactCount` from `@auction/ui/lax` or `@auction/ui/lax/helpers`.
- **Exact vs compact:** money is always exact (`MetricCell` values in full, "never £1.2k"). `formatCount` is the only compact form, for tabs and counters. `formatExactCount` is the exact form (see the table above).
- Negative amounts lead with a true minus sign (U+2212). Ranges use a spaced en dash (`MONEY_RANGE_SEPARATOR`).
- Never `new Intl.NumberFormat`, `.toLocaleString`, `.toFixed`, `"£" +` in app code (`localFormat` finding), and never a local date formatter or `toLocaleDateString` (`pnpm lint:datetime`).
- Sources: [`lib/money.ts`](../../packages/ui/src/lib/money.ts), [`lib/money-format.ts`](../../packages/ui/src/lib/money-format.ts), [`lib/money-parse.ts`](../../packages/ui/src/lib/money-parse.ts), [`lib/number.ts`](../../packages/ui/src/lib/number.ts), [`count.ts`](../../packages/ui/src/lax/count.ts), [`packages/datetime/src/date-style.ts`](../../packages/datetime/src/date-style.ts), [`scripts/check-datetime.mjs`](../../scripts/check-datetime.mjs).

---

## 5. Migration map and the kit-adoption ratchet

### Older import → lax replacement

From `OLDER_MODULES` ([`scripts/kit-adoption-rule.mjs`](../../scripts/kit-adoption-rule.mjs)) and the
[adoption plan](./lax-bid-kit-adoption-plan.md). Older path is `@auction/ui/components/<module>`.

| Older module | Kit replacement |
|---|---|
| `button`, `loading-button`, `Button` / `buttonVariants` from `@auction/ui` | `Button` (`loading`), `ButtonLink`, `TextLink` |
| `dialog` | `Dialog` (`ConfirmDialog`, `DenseDialog`, `FullScreenDialog`) |
| `sheet` | `Drawer` / `DrawerPanel` |
| `bottom-sheet` | `Drawer side="bottom"` |
| `skeleton` | `Skeleton` / `PageSkeleton` |
| `alert` | `Notice` |
| `access-denied-state` | `AccessDeniedState` from `@auction/ui/lax/access-denied-state` (same props and copy) |
| `radio-group` | `RadioGroup` / `Radio` / `RadioOption` |
| `badge` | `StatusBadge` / `Count` |
| `status-badge`, `dot-status-pill`, `live-badge`, `lot-auction-type-pill` | `StatusBadge` (shape `dot`, tone `live`) from `@auction/ui/lax/status-badge` |
| `input` | `Field` + `TextInput` |
| `label` | `Field` |
| `password-input` | `PasswordInput` |
| `checkbox` | `Checkbox` |
| `select` | `SelectMenu` / `NativeSelect` |
| `tooltip` | `Tooltip` |
| `dropdown-menu` | `Menu` |
| `progress` | `ProgressBar` |
| `kpi-tile` | `MetricCell` |
| `stat-strip` | `MetricStrip` (`@auction/staff-ui`) |
| `file-upload-trigger` | `FilePickerButton` |
| `live-dot` | `live-dot.css` (kit) / `StatusBadge live` |
| `access-denied-state` | `RouteErrorState` / `AccessDeniedState` (staff kit) |

Gap modules that now have a kit piece (K1, K2 merged): `record-row`, `list-row`, `inset-group` →
`RecordRow`/`RecordList`; `surface`, `card` → `Surface`; `typography` → `text-lax-*` and
`pageTitleClass`; `inline-action-menu` → `InlineActionMenu`; `popover` → `Popover`; `combobox` →
`Combobox`; `radio-card-group` → `RadioCardGroup`; `date-picker`, `time-picker`, `date-time-picker`
→ `DateInput`/`TimeInput`; `slider` → `Slider`. Those older modules are not yet in `OLDER_MODULES`,
so the ratchet does not count them; they move in wave 3 of the plan.

Hand-built patterns the ratchet also counts (`FINDINGS` in the rule file): `buttonVariants()`
outside the kit, hand-written button classes, hand-rolled pills, `text-[NNpx]` (use `text-lax-*`),
`rounded-[Npx]` (use `rounded-lax-*`), Tailwind palette colours, the older `brand-NNN` scale,
`white`/`black` utilities, raw hex/rgb/hsl, local money/number formatting, spinners and
"Loading…", `loading.tsx` without `PageSkeleton`, `role="alert"`/`"status"` without `Notice`, and
forms with 2+ fields and no error summary.

### How the ratchet works

- [`scripts/check-kit-adoption.mjs`](../../scripts/check-kit-adoption.mjs) walks every Next.js app under `apps/*/src` (new UI apps are covered automatically) and counts findings per file with [`kit-adoption-rule.mjs`](../../scripts/kit-adoption-rule.mjs). Tests, fixtures, `.d.ts`, Open Graph image modules and two exempt files are skipped.
- It compares with [`scripts/kit-adoption-baseline.json`](../../scripts/kit-adoption-baseline.json) (`files`: per file, per finding, the allowed count). The current totals are in `scripts/kit-adoption-baseline.json`.
- **Fails** when a file's count is higher than its baseline, or a file not in the baseline has any finding. Fix it with the kit; if it is a false positive, fix the detector, not the baseline.
- A count **below** the baseline passes with a hint to lower it (`--strict-lower` makes it fail). Lower it with `node scripts/check-kit-adoption.mjs --write-baseline`, which only lowers counts and refuses to raise one.
- Runs in CI as `pnpm lint:kit-adoption` (also checks `apps/web/scripts/check-colour-utilities.mjs --no-palette` and the rule's tests) and from `pnpm lint:ui-guardrails`.
- `pnpm lint:bid-public-kit` ([`check-bid-public-kit.mjs`](../../scripts/check-bid-public-kit.mjs)) keeps the older Button, Badge, Alert, Tabs and Input out of lax bid's public folders; its allowlist is empty and can only shrink. Other uses are accepted while the kit-adoption baseline lists them.
- Related guardrails: empty states, `FieldRow`, field text size, design clean-up (`scripts/*-guardrail.mjs`).

---

## 6. Gaps and work in progress

**In review** (open pull requests; their APIs are not final and are not documented here):

None at the moment.

**Moving older parts onto the kit.** `Stepper`, `Countdown`, `Disclosure` and `Pagination` (K3) and
the media placeholder, `LaxIllustration` and the react-hook-form adapter (K4) are in §3 and §4. The
older `countdown` already delegates to the kit `Countdown`; moving the other older parts
(`wizard-progress`, `wizard-nav`, `wizard-context-strip`, `timeline-stages`, `accordion`,
`collapsible`, `marketing-pagination`) is ongoing.

**Known gaps on `main`** (from code and [motion-coverage.md §2.1](./motion-coverage.md)):

- In-page `Tabs` panels do not fade yet (`tab-panels.tsx` sets no `data-lax-motion`; planned).
- No kit image component; images use `.lax-image-fade` and each product's own media components.
- Modules with no kit piece and no plan to add one use `@auction/marketing-ui` or staff-ui instead: `carousel`, `section-header`, `toc-nav`, `scroll-row`, `avatar`, `page-header`, `date-range-picker` (plan §6).

When a PR above merges, update this page in the same or the next PR.
