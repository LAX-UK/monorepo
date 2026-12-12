# Recipe: LAX screens on a Claude Design canvas (proven on lax account, 12 Dec)

Working example: design/boards/account/
(Main.dc.html = desktop page, Details-phone-error.dc.html = 375 + error,
Portfolio-empty.dc.html, Portfolio-loading.dc.html, canvas.json). COPY ITS STRUCTURE.

## Files you write (only these, under <root>/project/)
- canvas.json: pages per FLOW (ids [A-Za-z0-9_-]), boards keyed "<Flow>-<screen>-<variant>.dc.html",
  each {"x","y","w","h","title","page","expand":"fill"}. Desktop w=1440, phone w=375; h = your height estimate.
  Lay out each page's boards in rows: 80px between frames in a row, 120px between rows. First board "Main.dc.html".
  Keep the "designSystems" record exactly as in the example. Leave "notes" {}.
- One .dc.html per artboard.

## Head (exact)
<script src="./support.js"></script>
<link rel="stylesheet" href="ds/lax/components/bundle.css">
<script src="ds/lax/components/bundle.js"></script>
Helmet: the two @font-face rules + body{margin:0}, copied from the example. Do NOT add an a{color} rule: it overrides kit ButtonLink/TextLink label colours. Style plain links inline.

## Root
<div data-theme="light|dark" data-lax-density="client|staff" [data-lax-product="account" on lax account only]
 style="min-height: <h>px; background: var(--lax-page) (staff: var(--lax-canvas)); color: var(--lax-fg); font-family: var(--font-lax); ...">

## Components = real kit, mounted (window.LAX)
<x-import component-from-global-scope="LAX.<Name>" prop="..."></x-import>; kebab-case props; children = content.
Props: design/kit/components/index.d.ts and each
components/<Name>/README.md. 50 kit components (Button, ButtonLink, TextLink, PlainLink, Field, TextInput,
PasswordInput, MoneyInput, NativeSelect, SelectMenu, Checkbox, Switch, ToggleRow, ErrorSummary, Notice,
StatusBadge, EmptyState (illustration= easel|frame|gavel|parcel|ledger|plinth|search|lock|ticket|askew,
heading-level="h2"), RouteErrorState, Skeleton (class-name only h-3/h-4/h-5/h-16/w-full/w-40/size-16 exist;
size via a wrapping div), ListToolbar, FilterChip, SortButton, TabNav, Tabs, SegmentedControl, Menu, Dialog,
ConfirmDialog, Drawer, Toaster, MetricCell, Sparkline, Meter, ProgressBar, FactList, Count, Kbd, SearchPalette,
SelectionBar, FileAttachment, FilePickerButton, PresetCards, TokenInput, MarkerChip, DashboardEyebrow, Tooltip).
`style` on x-import keeps only width/height/position: wrap in a div for layout.
Overlays (Dialog, Drawer, Menu) shown open: one per artboard, its open prop "{{ yes }}" with renderVals(){return {yes:true}}.
Marketing patterns (SiteHeader, MarketingFooter, MarketingBottomTabBar, MarketingWorkCard, MarketingArtistCard,
MarketingPageTitle, card family) are NOT mountable: copy their static markup from
components/<Name>/preview.html (the rendered markup + its compiled CSS classes) into the artboard; if that is
impractical, draw the region with tokens and log a gap "pattern not mountable on canvas".

## Styling plain markup: tokens only
Colours: var(--lax-page|surface|canvas|fg|muted|subtle(text only!)|line|line-strong|...), status via StatusBadge/Notice only.
Accent: var(--brand-accent-bid) only in lax bid, --brand-accent-shop only lax shop, --brand-accent-account only lax account; lax art none.
Spacing: calc(var(--spacing) * N). Radius: var(--lax-radius-control|card|menu|badge|pill).
Type: classes text-lax-12/13/14/16/20/24/28, font-lax-display for titles (Montserrat). Weights 400/500/600.
NO hex, NO rgb(), NO raw px except 1px borders, 44px touch minimums, frame/logo heights and max-width rems.
Logos: only the uploaded /_blob urls given in your brief (never redraw a mark).

## Data
Seed-like demo content only: names like "Alex Morgan", example.com emails, "Lot 12", £ amounts. No real people/PII.
Product names lowercase in all copy (lax bid, lax shop, lax art, lax account). Bid sells art, watches, cars,
jewellery: mix departments. Use the code's real copy (labels, headings, buttons) — read the page source.

## States
Draw only states the code really has (empty / loading / error / success). A state the code lacks = a gap row.
Per screen: desktop 1440 light. Plus one 375 light per screen. Plus ONE dark (data-theme="dark") per flow.
States as extra artboards of the same screen.

## Gaps (return as TSV rows, exact columns)
app <TAB> screen <TAB> element <TAB> code path <TAB> kind (missing-in-system | code-deviates | not-mountable) <TAB> note
Examples from the pilot:
account	Personal details	side nav (AccountNav)	apps/account/src/components/shell/account-nav.client.tsx	missing-in-system	no SideNav in kit; drawn with tokens
account	Personal details	page description copy	apps/account/src/app/account/profile/page.tsx	code-deviates	"LAX Bid, LAX Shop and lax.art" breaks lowercase product-name rule
account	Addresses	default badge	apps/account/src/components/address-book.client.tsx	code-deviates	uses old DotStatusPill, not StatusBadge
account	all	primary button	apps/account/src/components/account-button.tsx	missing-in-system	teal account primary button/focus ring is app-local, not in kit bundle

## Self-check before handing back
grep your .dc.html files for '#[0-9a-fA-F]{3,6}\b' and 'rgb(' outside helmet @font-face: must be zero.
Every x-import name must exist in index.d.ts. Every board in canvas.json has its file and vice versa.

## Proven on the real canvas (12 Dec)
Object/array/function props passed as {{ hole }} from renderVals work (MetricCell item, ListToolbar tabs, Dialog footer built with window.React.createElement). Use that for ReactNode slots (EmptyState actions, Dialog footer) instead of placing buttons outside.

## Quality bar (owner, 12 Dec): professional, exact, perfect
- Copy, labels, field order, columns, buttons, empty/error text word-for-word from the code; cite the source file in a comment at the top of each board.
- Layout matches the real page: same shell, nav order, max-width, spacing tokens, component variants and sizes.
- Realistic, non-personal sample data.
- No clipped text, overlaps or empty areas; consistent 1440/375 grids.
- Re-read every board against its source before finishing. Can't be exact with kit components → gap row, never an approximation.
- Every canvas gets an independent review (boards vs code + test site screenshots) before it is called done.

## Code source
Read app code from this branch's own checkout (it is cut from origin/main). Put the commit SHA (git rev-parse origin/main) in every board's Source comment.

## Where things live
- Canvases: design/boards/<product>/ (account, art, bid, bid-admin, lax-admin, shop), each with canvas.json + *.dc.html.
- Kit reference: design/kit/components (index.d.ts, README.md and preview.html per component).
- Missing P1 screens per product: design/boards/coverage/<product>-p1.tsv (columns: product, route, screen, audience, flow, state, viewport, status, priority, code_path, note).
- Add new boards to the product's canvas.json; never delete or restyle existing boards.
