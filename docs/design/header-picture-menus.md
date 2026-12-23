# Picture menus in every LAX header (design for approval)

lax bid, lax art, lax shop and lax account public headers, desktop mega menu and phone drawer. Design only; nothing here is built. Written against `main` on 14 Dec 2026 (`3c989620`). Mockup: [`header-picture-menus/mockup.html`](header-picture-menus/mockup.html) (self-contained; open it in a browser).

## In short

The lax bid Artists menu (`bid-artists-menu.md`, built in #2090–#2109) set the pattern: **browse links on the left, a row of picture tiles on the right**, 152 × 190 tiles, 4 / 5 / 6 of them at 1024 / 1280 / 1440 px, drawn on the server, pictures fetched only when the menu opens, and the plain link list when the catalogue is slow or empty. This design applies the same pattern to every header menu that has something worth a picture, across the family:

| Product | Menu | Tiles show | Fallback order |
|---|---|---|---|
| lax bid | **Auctions** | Sales: cover picture, title, Live badge or date | Live now → coming up → departments (never results) |
| lax bid | **Results** (becomes a menu) | Latest finished sales with their top lot | — |
| lax bid | Artists | Unchanged (approved, built) | Featured → top-up |
| lax bid | Sell | One promo tile (the Sell page cover) | Text only |
| lax art | **Exhibitions** | Shows: cover, title, dates, venue | Current → upcoming → past |
| lax art | Artists | Tile row in place of the name-plus-one-picture list (**Figma must confirm**) | Featured → newest |
| lax art | Artworks | Mediums with a cover picture (**Figma must confirm**) | Text column |
| lax shop | Editions | Categories with their cover picture | Text column |
| lax shop | Artists | Tile row (same card as lax bid and lax art) | Featured → A to Z |
| lax account | — | No header menus (side menu only); nothing changes | — |

One shared tile row and two shared cards (the existing artist card and one new "menu tile" for sales, shows and categories). Per-menu data adapters behind one cached loader. No new client code on any page, and no change to lax bid Home's JavaScript. On the phone, the drawer stays names only.

**One family, not one product.** The panel structure, tile size, type, spacing, hover, focus, placeholder, badges and states are identical in all three products. What differs is only what each product already owns: its lockup (the lax art logo never changes), its typeface where it has one, and its single accent in the LAX top bar (navy is lax bid only, aubergine lax shop, teal lax account, ink for lax art). The tiles themselves carry **no accent**: ink text on the panel surface, so a row of sales on lax bid and a row of shows on lax art read as the same object.

## 1. Inventory

### lax bid (`apps/web`)

Menu data: `apps/web/src/lib/marketing/mega-menu-catalog.ts`; built and cached by `loadCachedMegaMenu` (`apps/web/src/lib/marketing/mega-menu-sections.server.ts:60`); drawn by `SiteHeader` (`apps/web/src/components/layout/site-header.tsx:27`) over the shared `MarketingHeaderMegaNav` (`packages/marketing-ui/src/header/marketing-header-mega-nav.tsx`).

| Item | Opens today | Where | Recommendation |
|---|---|---|---|
| Auctions | Plain list under the trigger: Live now (only while a sale is live), Ending soon (only while lots close within 24 h), Upcoming auctions, Auction calendar, Auction alerts | `mega-menu-catalog.ts:21-31`; activity from `nav-activity.server.ts:38` | **Pictures.** Browse links left, sale tiles right (§2.1) |
| Results | **Plain link** to `/results`, no panel (`linkHref`); the drawer lists Sale results and Sold lots | `mega-menu-catalog.ts:33-42` | **Pictures.** Becomes a menu: two browse links plus result tiles (§2.2, HM6) |
| Artists | Browse links plus Featured artists tile row (approved AM1–AM16) | `mega-menu-catalog.ts:44-56`, `artists-menu-aside.tsx:72-94`, `menu-artists.composer.ts:71` | Keep as built. It is the reference for everything here |
| Sell | Plain list of 10 links | `mega-menu-catalog.ts:58-73` | **One promo tile** beside the links (§2.4, HM9) |
| About us, Contact us, FAQ | Plain links in the LAX top bar | `header-nav-config.ts:48` | **Text.** Utility links, never pictures |
| Account, search, theme | Controls | `bid-header-account.tsx`, `header-search.tsx` | Unchanged |

Phone: `BidPhoneMenu` (`bid-phone-menu.tsx:29`) strips `aside` and puts `featuredLinks` before `items`; loads on idle through `BidPhoneMenuMount`.

### lax art (`apps/art`)

Items: `apps/art/src/lib/layout/art-nav.vm.ts:23-29`; data: `art-header-nav.composer.ts` (8 featured artists from the `featured_artists` placement, object types, `resolveWithin` 1.2 s, :12, :43-48); sections built **in the client component** `art-header.client.tsx:63` from plain data (`art-chrome.composer.ts:33`).

| Item | Opens today | Where | Recommendation |
|---|---|---|---|
| Artists | `MegaMenuFeaturedList`: up to 8 names, one 224 px 4:5 picture that follows hover and focus (Figma `521:7889`) | `art-nav.vm.ts:77-102`; `marketing-header-mega-nav.tsx:494-523` | **Tile row**, as lax bid (HM12). Figma must confirm |
| Artworks | Column panel "By medium": one link per object type, "View all artworks" | `art-nav.vm.ts:105-129` | **Medium tiles** using the facet's `coverImageUrl` (dropped today, `art-header-nav.composer.ts:32-39`). Figma must confirm |
| Exhibitions | Plain list: Current, Upcoming, Past; no pictures, no view-all | `art-nav.vm.ts:63-67`, `:144` | **Pictures.** Show tiles (§2.5) |
| Art Hub | Plain link | `art-nav.vm.ts:145-146` | **Text** (open question Q5) |
| Collecting | Plain link | `art-nav.vm.ts:145-146` | **Text** |

Phone: `art-phone-menu.tsx:18` builds every item as a flat link (`buildArtMegaNavSections(null)`), then Visit us, Enquire, Help (`art-help-links.ts:9-13`).

### lax shop (`apps/shop`)

Config: `apps/shop/src/components/header/header-nav.config.ts`; data: `apps/shop/src/lib/ecosystem/shop-header-nav.server.ts` (6 featured artists, else A to Z; 6 categories; 1.2 s cap, :15, :57-72); sections built in the client component `shop-mega-menu.client.tsx:37-49`; header composed on the server in `shop-header.tsx:10-39`.

| Item | Opens today | Where | Recommendation |
|---|---|---|---|
| Editions | Column panel: "Browse" (All editions, Available now, All categories) and "Categories" (up to 6), "View all editions" | `header-nav.config.ts:36-59` | **Category tiles** beside the browse links (§2.8) |
| Artists | `MegaMenuFeaturedList` with portraits; a plain link below 3 artists | `header-nav.config.ts:61-88` | **Tile row**, same as lax bid and lax art (§2.9) |
| Merchandise | Plain link, only when enabled | `header-nav.config.ts:91-99` | **Text** |
| Basket, Orders, Help links | Phone shortcuts and help (`shop-header.client.tsx:35-53`) | | **Text** |

There is no stored "collection" entity in lax shop: the home "Start a collection" tiles are built from price bands and categories (`apps/shop/src/lib/home/home-browse-paths.ts:27-34`). Categories (`shop_category.coverImageUrl`, public `imageUrl`) are the real picture source.

### lax account (`apps/account`)

No public mega menu. The header (`apps/account/src/components/shell/account-frame.tsx:69-93`) is the LAX top bar, the lockup, theme and the avatar menu; navigation is a left menu (`:100-104`, items `account-nav.vm.ts:64-94`) and a bottom tab bar on the phone. **Recommendation: no change.** lax account is a task place (portfolio, money, security); pictures in its menu would slow the tasks and add nothing. It keeps teal as its one accent.

## 2. Per menu: what the tiles show and in what order

Common rules for every tile row (inherited from AM2, AM3, AM12, AM13):

- Up to **6 tiles** are drawn; CSS shows **4 at 1024 px, 5 at 1280 px, 6 at 1440 px**. Tiles are fixed at **152 px wide**, picture frame **152 × 190 (4:5)**.
- Under the picture: **title** (label font, 14/20 medium, `on-surface`, up to 2 lines, then ellipsis), then **one or two quiet lines** (12/16, `on-surface-variant`, one line each, ellipsis).
- The row heading (12 px semibold `on-surface-variant`) names what the row is; a **view-all link** sits at the end of the heading line.
- A row with fewer tiles than the width allows keeps tile size and sits left. A row with **no** tiles is not drawn and the panel is today's plain list.

### 2.1 lax bid · Auctions

**Panel.** Left: "Browse" with today's five links, unchanged, including the activity rule (Live now and Ending soon show only while they have something). Right: the sale row.

**Which sales, in order (HM4):**

1. **Live now.** Public sales that are running at render time (`status = active`, or `scheduled` whose `startTime` has passed and `endTime` has not; `inRoomNow` sales count as live). Order: soonest close first. Every live sale gets a tile before anything else, up to 6.
2. **Coming up.** Then public sales that have not started (`scheduled`, published, not test), soonest start first, filling the row to 6.
3. **Departments** (only when 1 and 2 are both empty; owner decision, 15 Dec). In a quiet week the row shows the departments instead of sales: the same tiles, in the same order and with the same pictures as Home's Departments section (`buildDepartments`, `apps/web/src/lib/home-sections/departments.ts`: the staff picture, else the latest sold lot's, else the latest lot's; departments with open lots first, then the list's own order; a department with no picture is left out). The row takes the first 6, drawn 4 / 5 / 6 by width. Each tile is the department's picture, its name as the title, and no quiet lines (a per-department sales count is not read cheaply, so none is shown), linking to `/departments/<slug>`. Under the row sits one muted line, "No sales open right now.", then a "Get auction alerts" text link (the same address as the "Auction alerts" browse link). With fewer than 3 departments with a picture (Home's own minimum) there is no row and the panel is today's plain list.

**The Auctions menu never shows results.** Results is its own item and gets its own picture menu (§2.2); the Auctions menu has no results state, tile or fallback.

Test sales (`isTest`), unpublished and cancelled sales are never shown. ATG-run sales show like any other (their dates come from `atgDisplaySale`, as on the Results page).

**Heading and view-all by state:**

| What the row holds | Heading | View-all |
|---|---|---|
| Only live sales | Live now | "View live auctions" → `/sales?tab=live` |
| Live, then coming up | Live and coming up | "Auction calendar" → `/sales` |
| Only coming up | Coming up | "Auction calendar" → `/sales` |
| Neither (quiet week) | Departments | None for now: there is no departments index page (the routes are `/departments/<slug>` only). Add "All departments" when one exists |

**Department balance (HM5).** lax bid sells art, watches, cars, jewellery, coins and more; a menu of six paintings reads art-only. Live sales are never dropped for balance (they are what the visitor came for). For the coming-up fill: candidates are read in date order (up to 18); **at most 2 tiles per department** while another department has a candidate in the next 30 days; the remaining places then fill by date. The department is a sale's first `categoryIds` entry (`DEPARTMENTS`, `packages/domain/src/departments.ts:36`). The tile shows the department on its second line, so the balance is visible.

**Picture (HM7).** The one rule for sale pictures already used on Home (`apps/web/src/lib/home-sections/sale-picture.ts:43`, `pickSalePicture`):

1. the sale cover staff set: `coverSlotAssets.phone` (the portrait-ish slot made for 4:5 frames), else `coverSlotAssets.default` (`saleRowCover`, `:31`), cropped to cover the frame **at its focal point**;
2. else the sale's lead lot (`pickCoverLeadLot`: featured lots first), shown **whole on the work mat** (7 % padding), as every lot picture is;
3. else the **hatched placeholder** (`MediaPlaceholder`, standard label, since the frame is wider than 120 px).

**Lines under the title:**

| State | Line 1 | Line 2 |
|---|---|---|
| Live | **Live** badge (approved neutral `LiveBadge`, `packages/ui/src/components/ui/live-badge.tsx`: neutral fill, red pulsing dot) then the close line: "Closes in 2 hours 10 minutes", ticking "Closes in 42:09" in the final hour (domain close-line rule, `useSaleCloseLine`). For a room sale running now: "In the room now" | Department · format ("Watches & clocks · Online") |
| Coming up, more than 7 days | "Sat 19 Dec, 11:00 GMT" (`formatWhen`; year only when not this year). Line 1 never wraps: when the year shows and the line would not fit 152 px, the time moves to line 2 ("Mon 4 Jan 2027") | Department · format ("Paintings · Online"), or with the moved time "10:00 GMT · Coins & medals" |
| Coming up, within 7 days | "Fri 18 Dec, 14:00 GMT" | "Opens in 3 days 10 hours" (`coverTimeLeft`), "Opens in 42:09" ticking in the final hour |
| Departments (quiet week) | none | none |

The badge sits **on the text line, not over the picture**: it never fights a cover for contrast, and the picture stays clean (approved rule: one frame, picture untouched). Times are London time with the zone, no chip (approved 10 Nov). Countdown words are the approved cover rule (CD5): date beyond 7 days, days and hours within a week, hours and minutes within a day, minutes and seconds in the final hour. See HM8 for how the ticking stays within the JavaScript budget.

### 2.2 lax bid · Results

Results becomes a menu (HM6). **Left:** "Browse": Sale results (`/results`), Sold lots (`/results?view=lots`). **Right:** "Latest results", view-all "All results" → `/results`.

- **Which sales:** ended sales whose results summary is `final`, newest close first (`loadResultsSalesPage` order), same department balance as §2.1 (at most 2 per department while others exist in the last 60 days). "Finalising" sales are left out (their figures are not ready).
- **Picture:** the sale's top lot (`resultsSummary.topLot`), else its best sold lot with a picture (`pickResultsCovers(row)[0]`, `results-page.vm.ts:87`), whole on the work mat; else the sale cover; else the hatch.
- **Lines:** title; "Ended Thu 10 Dec"; "Top lot £8,750" (hammer with premium, as the Results page). For ATG-run sales with no LAX price: "42 of 50 sold".
- **No results yet** (new environment): the trigger stays today's plain link to `/results`.

### 2.3 lax bid · Artists

As built (AM1–AM16). The only change is mechanical: its row becomes the generic tile row with the artist card plugged in (§4), so it is pixel-identical before and after.

### 2.4 lax bid · Sell

Sell is a task menu; its value is the links. Recommendation (HM9): keep the ten links (in two columns, "Selling with us" and "By department", no copy change) and add **one promo tile** at the right: the Sell page cover staff already choose in Bid admin › Page covers (`PAGE_COVERS_TAG`), 4:5, titled "Start a submission", line "Free valuation from our specialists". If no Sell cover is set the tile is not drawn. No live data, so no loader cost.

### 2.5 lax art · Exhibitions

**Left:** "Browse": Current, Upcoming, Past (today's links), plus "Visit us" (`/visit`). **Right:** the show row.

- **Which shows, in order (HM10):** current shows (start ≤ today ≤ end, London date, as `drizzle-editorial.repository.ts:452-475` works it out), **featured first**, then soonest closing; then upcoming, soonest opening; and only if both are empty, the latest past shows (most recent end first). Same 6 max, 4/5/6 by width. All kinds (exhibition, film, event) appear; the kind shows on line 2 when it is not an exhibition.
- **Heading:** "On now" / "On now and coming up" / "Coming up" / "Past exhibitions". View-all "All exhibitions" → `/exhibitions`.
- **Picture:** `coverUrl` (shop-api `coverMediaKey`), cropped to cover; else the first installation picture; else the hatch.
- **Lines:** title; dates as a range, "12 Nov – 31 Jan 2027" (year only when not this year; "Until 31 Jan" when open-ended start; "From 12 Nov" when open-ended end); venue name on line 2 ("Mayfair gallery"), or "Film" / "Event" + venue.
- **Status mark:** no live dot (an exhibition is not live bidding). Current shows carry no badge; the heading says "On now". Upcoming shows within 7 days read "Opens Fri 18 Dec" on line 1. No countdowns on lax art.
- **Editorial switched off** (`isArtEditorialEnabled()` false) or nothing published: today's plain list.

**Figma must confirm** the tile crop (4:5 from usually landscape covers), the date wording and the heading words before build; the lax art logo and header bar stay exactly as they are.

### 2.6 lax art · Artists

Tile row with the shared artist card at `density="menu"`, replacing `MegaMenuFeaturedList` (HM12). Data unchanged: `featured_artists` placement, else newest (`art-header-nav.composer.ts:16-25`), cut from 8 to 6. Picture: portrait, else the artist's lead edition picture on the mat, else hatched initials. Line 2: nationality and dates. "View all artists" stays. **Figma `521:7889` must be updated first**; until then lax art keeps its list (open question Q1).

### 2.7 lax art · Artworks

Left: "Browse": All artworks, then only the mediums that have no cover picture, as text (in the mockup, "Glass"), so no medium appears twice. Right: "By medium" tiles: the object types with a `coverImageUrl`, in the existing order, max 6 (a seventh with a cover falls back to the Browse list); picture whole on the mat (it is a work). No line 2 (counts go stale within the cache window). Figma must confirm.

### 2.8 lax shop · Editions

Left: "Browse": All editions, Available now, All categories (unchanged). Right: "Categories" tiles: the 6 categories already loaded (`artworkCount > 0`, not original works), picture `imageUrl`, else the newest edition picture in the category on the mat, else the hatch. View-all "View all editions" stays. This replaces the text "Categories" column; the same categories remain in the drawer as names.

### 2.9 lax shop · Artists

Tile row, same card and rules as lax bid and lax art. Data unchanged (featured, else A to Z, `artworkCount > 0`, 6). Picture: portrait, else `leadImageUrl` on the mat, else hatched initials. Below 3 artists today's plain link remains.

## 3. States (every menu)

| State | What shows |
|---|---|
| **Loading (server)** | The header waits at most **1.2 s** for all menu data together (each adapter raced in parallel; a warm cache answers in a few ms). There is no client loading state: the panel's contents are already in the page when it opens. |
| **Slow (> 1.2 s) / timeout** | That menu's panel is the plain link list (today's). The read keeps running and fills the cache, so the next page has pictures. Other menus are unaffected. |
| **Error** | Same as slow: plain list, no message. Errors are logged once per cache window, never shown. |
| **None** | Plain list. No "Nothing to show" message on a public page. For Results: the plain link, as today. |
| **One item** | One tile at the left at full size; heading and view-all kept. For Auctions a single live sale is followed by coming-up sales, so one tile is rare. |
| **Many** | 6 drawn, 4/5/6 shown by width; extras `display: none` (no picture fetched for them). The view-all leads to the rest. |
| **Long titles** | Two lines, then ellipsis; tile keeps its width. The full title stays in the DOM, so screen readers read it whole. Long lines 2/3 cut with ellipsis. |
| **Picture arriving** | The hatched placeholder sits under the picture and is covered when it arrives. No shimmer, no fade (both need client code). |
| **Missing / broken picture** | Hatched placeholder (`MediaPlaceholder`): with initials for people (as today), with its standard label for sales, shows and categories (frame ≥ 120 px). A work keeps its mat; a broken work leaves the mat bare (as built for artists). |
| **Dark mode** | Tokens only (table below). The placeholder uses its `auto` tone; works keep the dark-mode mat edge (`--color-work-mat-edge`). |
| **Keyboard** | Trigger: Enter, Space or Down opens and focuses the first browse link. Every link in the panel, tiles included, carries `data-megamenu-link`, so Down/Up step through browse links → view-all → tiles left to right; Tab follows the same order; Escape closes and returns focus to the trigger. One key scheme across all products (AM13). |
| **Focus** | The shared `FOCUS_RING` around the whole tile (picture and text), 2 px, offset 4 px. |
| **Screen reader** | Each block has an `h3`; tiles are a `ul` labelled by the heading. Each tile is **one link** named by its title; the picture is hidden (`aria-hidden`). Status and dates are plain text after the link inside the list item, so they are read in order: "Old Masters and British Pictures, link. Live. Closes in 2 hours." The ticking clock is **not** a live region. |
| **Reduced motion** | No picture zoom on hover; the live dot stops pulsing (`live-dot.css` reduced-motion rule); the panel's open motion already respects it. |
| **Phone (< 1024 px)** | No pictures. See §3.1. |
| **Signed in** | Tiles are the same for everyone (session-free, cacheable). Browse links keep their signed-in hrefs on the client as today (`restoreMegaMenuAuthedHrefs`). |

### 3.1 Phone drawer

Names only, everywhere (HM14). Pictures in a long drawer push Sell and the help links off the screen, and on a phone the menu is a route list, not a showcase.

- lax bid: unchanged except **Results** keeps its two links. Artists keeps its chosen names first (built). Auctions keeps its links; "Live now" appears only while something is live, which already takes the visitor to the live list.
- lax art: today every item is a flat link. Exhibitions and Artists become accordions with their browse links (Current / Upcoming / Past, and the 6 artist names), matching lax shop and lax bid. Art Hub and Collecting stay links.
- lax shop: unchanged.

### 3.2 Light and dark tokens

| Part | Token | Light | Dark |
|---|---|---|---|
| Panel | `--color-surface` (lax bid) / `--lax-surface` | `#ffffff` | `#181a1a` (bid `#1a1c1c`) |
| Title | `on-surface` = `--lax-fg` | `#181a1a` | `#ededeb` |
| Heading, lines | `on-surface-variant` = `--lax-muted` | `#5b5e5e` | `#a4a7a7` |
| Panel hairline | `nav-border` / `--lax-line` | `#e6e8eb` | `#2b2e2e` |
| Work mat | `--color-work-mat` → `surface-container-low` | `#f3f3f2` | `#141616` + edge `#2f302f` |
| Live badge | `--lax-neutral-bg` / `--lax-neutral-fg`, dot `--lax-live-dot` | `#f0f0ef` / `#454848`, `#e83030` | `#282b2b` / `#c4c7c7`, `#ff5a4f` |
| Product accent (top bar underline only) | `--brand-accent-bid` / `-shop` / `-account`; lax art ink | `#091f5b` / `#5a2a5c` / `#0f766e` | `#a5b7e9` / `#d6a8d4` / `#2dd4bf` |

Navy never appears in lax art, lax shop or lax account; teal only in lax account. The tiles use none of them.

## 4. Architecture

### 4.1 One component, many adapters

```
packages/marketing-ui/src/header/
  marketing-mega-menu-tile-row.tsx      MarketingMegaMenuTileRow      (generic, server-safe)
  marketing-menu-tile.tsx               MarketingMenuTile             (sale / show / category / promo)
  marketing-mega-menu-artist-row.tsx    thin wrapper: TileRow + MarketingArtistCard density="menu"
  menu-tile-picture.tsx                 MenuTilePicture               (cover | work | none → placeholder)
  load-menu-asides.ts                   loadMenuTiles(adapters, timeoutMs)
```

- **`MarketingMegaMenuTileRow`** (generalised from `MarketingMegaMenuArtistRow`, which keeps its export): `heading`, `viewAllHref`, `viewAllLabel`, `headingId?`, and `children` as an array of tiles. It owns the `ul` labelled by the heading, the 4/5/6 visibility classes (`TILE_VISIBILITY_CLASSES`), the max of 6 and the "no tiles → render nothing" rule. It knows nothing about sales or artists (open/closed: a new menu adds an adapter, not a branch).
- **Two cards, one frame.** `MarketingArtistCard density="menu"` for people and makers (unchanged). `MarketingMenuTile` for everything else: `href`, `title`, `picture: MenuTilePicture`, `status?: ReactNode` (a badge), `lines: [string | ReactNode, string?]`, `linkAttributes`. Same 152 × 190 frame, same type, hover and focus as the artist card; both use the one `MenuTilePicture` (CSS background over the placeholder, as `artists-menu-aside.tsx:24-50` does, so a failed picture shows the hatch, never a broken-image icon).
- **Adapters (single responsibility, dependency-inverted).** Each menu has a pure function from its product's data to `MenuTileVM[]`, plus a tiny reader injected into it (as `MenuArtistDirectory` is today):

| Adapter | App | Reads | Pure selector (unit-tested) |
|---|---|---|---|
| `menuArtists` (exists) | web | `/artists/browse` ×2 | `selectMenuArtists` |
| `menuAuctions` | web | `GET /sales?statuses=active,scheduled&sort=startAsc&limit=18`, then, only if empty, ended (for department pictures) | `selectMenuAuctions(rows, now)`: state, order, department cap; `selectMenuDepartments(categories, rows)`: Home's `buildDepartments` |
| `menuResults` | web | `GET /sales?status=ended&sort=endDesc&limit=18` | `selectMenuResults(rows)`: final only, top lot, department cap |
| `menuSellPromo` | web | page covers (already cached) | — |
| `artMenuExhibitions` | art | `listExhibitions("current"/"upcoming"/"past")` | `selectMenuExhibitions(current, upcoming, past)` |
| `artMenuArtists`, `artMenuMediums` | art | existing header reads | map only |
| `shopMenuCategories`, `shopMenuArtists` | shop | existing header reads | map only |

- **One loader.** `loadMenuTiles({ auctions: adapter, results: adapter, … }, 1200)` runs every adapter in parallel, each wrapped in `resolveWithin(…, 1200, [])` (`@auction/marketing-ui/resolve-within`), and returns `Record<sectionId, MenuTileVM[]>`. Each app's `loadCachedMegaMenu` equivalent (`react.cache`) calls it once per request. Each app's **server** header then attaches asides with one helper, `withMenuAsides(sections, tiles, renderers)`, which generalises `withArtistsMenuAside`.
- **Shared nav.** `MarketingMegaNavSection.aside` is already there. One change: the `aside` branch is checked **before** `columns` so lax shop Editions can move its "Browse" column into `items` and use an aside. lax art and lax shop build sections in client components today (`art-header.client.tsx:63`, `shop-mega-menu.client.tsx:37`); they gain a server-drawn `asides: Record<id, ReactNode>` prop from their server header (`art-chrome.composer.ts`, `shop-header.tsx`) and merge it into the sections they already build. No adapter or tile code goes to the client.

### 4.2 Caching and revalidation

| Menu | Fetch policy | Tags | Cleared when |
|---|---|---|---|
| Auctions, Results | **New `megaMenuSales`**: revalidate **60 s** | `catalogue-mega-menu`, `catalogue-sales` | Worker projector purges `catalogue-sales` on `sale.published`, `unpublished`, `cancelled`, `rescheduled`, `ended`, `test_flag_changed` (`packages/domain/src/public-page-cache.ts`, `web-public-cache.ts`). Staff edits of a sale's cover and details already call `revalidateCatalogue` (`revalidate-catalogue.ts:15-20`), which purges `catalogue-mega-menu`. |
| Artists (bid) | `megaMenu` 300 s | `catalogue-mega-menu` | Artist save (built) |
| Sell promo | page-covers | `page-covers` | Page cover save (`page-covers.actions.ts:52`) |
| lax art Exhibitions | existing `PUBLISHED_CACHE` 120 s | `art:editorial` | Every editorial write in shop-api posts `art:editorial` (`art-cache-invalidation.ts:23-37`) |
| lax art Artists | 300 s | `art:artists` | Artist and placement writes (built) |
| lax art Artworks (mediums) | 300 s | `art:artwork-object-types` | **Gap:** never purged. Add it to `REVALIDATABLE_ART_TAGS` and to the artworks scope in `http-art-cache-invalidator.ts` |
| lax shop Editions, Artists | 300 s | `shop:categories`, `shop:artists` | **Gap:** nothing purges `shop:*`. Add `/api/revalidate` to lax shop (mirroring lax art's route and secret) and have shop-api post the tags after category, artist and placement writes |

**A sale going live has no event** (it starts by the clock). So the Auctions state is decided **at render from the instants** (`startTime`, `endTime`), not from `status` alone, and the 60 s window bounds how long a just-started sale can be missing from the list. Because the panel can be opened long after the page rendered, the time line is client-updated (HM8).

### 4.3 JavaScript and pictures

- **Zero growth on lax bid Home** (`scripts/route-js-baseline.json`, Home 399.7 KB gzip; target: unchanged at the recorded 0.1 KB). Tiles, cards, adapters and loader are server-only. The only client component in a tile is `CoverTimeLine` for live and within-a-week sales, and its module is **already in Home's bundle** (Home cover and Coming up rows, `home-coming-up-row.tsx`). The PR measures every marketing route, not only Home (HM8).
- **No new client modules** in lax art or lax shop; their tiles have no ticking line.
- **Page data**: about 1.5 KB gzip per tile row of 6 (HTML weight, not JavaScript). lax bid then carries up to four asides (≈ 5–6 KB). Accepted; HM15 lists the alternative.
- **Pictures**: none in the page until the menu opens (panel content mounts only while open); only shown tiles fetch (extras are `display: none`); each picture requested at **384 px wide** (2× the 152 px frame) through the image service; never `priority`, never preloaded. Sale covers use the art-directed slot with its focal point as `background-position`.

## 5. Decisions

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| HM1 | One pattern for the family | **Browse links left, tile row right**, identical structure, sizes and states in lax bid, lax art and lax shop | A: per-product patterns (lax art keeps name list + one picture); B: full-width tile grid with links below |
| HM2 | Which menus get pictures | Auctions, Results, Artists (bid); Exhibitions, Artists, Artworks (art); Editions, Artists (shop). Sell gets one promo tile. Utility, Art Hub, Collecting, Merchandise and all of lax account stay text | Pictures on every menu including Sell departments and Art Hub stories |
| HM3 | Tile size and count | One 152 × 190 (4:5) frame for every tile kind, 4/5/6 at 1024/1280/1440, max 6 drawn | Landscape 3:2 tiles for sales and shows (232 × 155, 3/4/4): suits covers but breaks one family size |
| HM4 | Auctions order | **Live now → coming up → departments**; never results (they live in the Results menu, §2.2); live never dropped; state from instants at render | Coming up only (no live); live only with text fallback |
| HM5 | Department balance (bid) | Live exempt; coming up and results **max 2 per department** while another department has a candidate (30 days ahead / 60 days back); department shown on line 2 | No rule (date order only); staff-pinned order (Home pins) |
| HM6 | Results in the header | **Becomes a menu** with Sale results / Sold lots and "Latest results" tiles | Keep the plain link (one click to `/results`) |
| HM7 | Sale picture | Approved sale-picture rule: cover (phone slot, else default, at focal point) → lead lot on the mat → hatch | Lead lot always (consistent with Results, ignores staff's cover) |
| HM8 | Countdown in the menu | Reuse **`CoverTimeLine`** (already in Home's bundle): approved CD5 words, seconds in the final hour, updated on open. Merge only if Home is unchanged and no marketing route grows; else ship static server text ("Closes today, 18:00 GMT") | Static text always (no tick); a new menu-only ticker (new JS) |
| HM9 | Sell menu | Links in two columns + **one promo tile** from the Sell page cover | Text only; department tiles (watches, cars…) |
| HM10 | Exhibitions order | Current (featured first, then soonest closing) → upcoming → past fallback | Featured only; upcoming first |
| HM11 | Status marks | Neutral `LiveBadge` on the text line for live sales only; no badge on shows; no badge over pictures | Badge over the picture corner; "Now on" badge for shows |
| HM12 | lax art and lax shop Artists | Move to the tile row with the shared artist card (shop now; art after Figma) | Keep `MegaMenuFeaturedList` in both |
| HM13 | Architecture | Generic `MarketingMegaMenuTileRow` + two cards (`MarketingArtistCard` menu, new `MarketingMenuTile`) + per-menu pure adapters + one `loadMenuTiles` with a 1.2 s cap | One component per menu; client-drawn tiles from data |
| HM14 | Phone | **Names only**; lax art drawer gains Exhibitions and Artists accordions | Small thumbnails in the drawer; a horizontal picture strip at the top |
| HM15 | Page weight | Accept ≈ 1.5 KB gzip HTML per row (≈ 6 KB on lax bid) | Fetch panel content on first open (needs client code and shows a delay) |
| HM16 | Freshness | Auctions/Results **60 s** + `catalogue-sales` tag; close the two purge gaps (art object types, lax shop tags) | Keep 300 s everywhere; no-store for Auctions (API read every page) |
| HM17 | Accent in tiles | **None.** Ink text; accent only in the LAX top bar's current-product underline | Product accent on headings or view-all links |

## 6. Open questions (with the default we will use)

1. **lax art tile row.** Does the lax art Figma move Artists, Artworks and Exhibitions to the tile row? Default: lax art Exhibitions ships first once Figma confirms the tile; Artists and Artworks follow the Figma update; until then lax art keeps its current menus. The lax art logo and bar do not change in any case.
2. **Results as a menu.** Is losing the one-click Results link acceptable? Default: yes (HM6), with "Sale results" first in Browse.
3. **Department cap.** Is 2 per department right, and should live sales be exempt? Default: 2, live exempt.
4. **Final-hour ticking.** If the measurement shows any route growth, do we accept static close text in the menu? Default: yes, static text.
5. **Art Hub / Collecting pictures.** Should Art Hub show the latest 3 stories as tiles? Default: no, plain links (Figma first).
6. **Sell promo copy.** "Start a submission" / "Free valuation from our specialists". Default: these words, using approved Sell copy.
7. **Exhibition covers are landscape.** Is a 4:5 centre crop acceptable, or should staff get a focal point on exhibition covers? Default: centre crop now; add a focal field only if Figma asks.
8. **lax shop revalidation route.** Add `/api/revalidate` to lax shop now (needed for HM16)? Default: yes, in the lax shop PR.

## 7. PR plan

Small PRs, each mergeable on its own; nothing changes for visitors until the per-menu PRs.

1. **Shared tile row (marketing-ui).** Extract `MarketingMegaMenuTileRow`, `MenuTilePicture`, `MarketingMenuTile`; `MarketingMegaMenuArtistRow` becomes a wrapper; `aside` checked before `columns`; `loadMenuTiles`. *Proves:* lax bid Artists pixel-identical (before/after screenshots 1024/1280/1440, light/dark); tests for markup, labels, hidden pictures, `data-megamenu-link`, 4/5/6 visibility, empty row.
2. **Bid Auctions data.** `megaMenuSales` policy; `menuAuctions` adapter and `selectMenuAuctions` (state from instants, order, department cap, fallback to results). *Proves:* unit tests for live / mixed / upcoming / fallback / test sales hidden / ATG / department cap / time line text at 8 days, 3 days, 2 hours, 42 minutes.
3. **Bid Auctions panel.** Attach the aside in `SiteHeader`; `CoverTimeLine` on live and within-week lines. *Proves:* route-JS check for Home (399.7 KB unchanged) and every marketing route; screenshots: live, mixed, coming up, results fallback, none (plain list), one tile, long title, missing picture, keyboard focus, dark, 1024/1280/1440.
4. **Bid Results menu.** `menuResults` adapter; Results section becomes a menu; plain link when none. *Proves:* unit tests (final only, top lot, ATG figure); screenshots light/dark, 1024/1440; drawer unchanged.
5. **Bid Sell promo.** Two-column links and promo tile from the Sell page cover. *Proves:* screenshots with and without a cover.
6. **lax shop.** Server `asides` prop; Editions categories and Artists tile rows; `/api/revalidate` route and shop-api purges. *Proves:* screenshots 1024/1440 light/dark, phone drawer unchanged, purge test.
7. **lax art Exhibitions** (after Figma). Server `asides` prop; `artMenuExhibitions`; drawer accordions. *Proves:* current / upcoming / past fallback / editorial off; screenshots; prerendered home still prerenders.
8. **lax art Artists and Artworks** (after Figma `521:7889` update). Tile rows; `art:artwork-object-types` purge. *Proves:* screenshots; `MegaMenuFeaturedList` removed only when no product uses it.

PR 1 first; 2 can run beside it; 3 needs 1 and 2; 4–6 need 1; 7–8 wait for Figma.
