# lax bid header: pictures in the Artists menu (design for approval)

lax bid (London Auction Xchange LTD), public header, desktop mega menu and phone drawer. Design only; nothing here is built yet. Written against `main` on 11 Dec 2026. Mockups: [`mockups/bid-artists-menu/index.html`](mockups/bid-artists-menu/index.html).

## In short

The Artists menu on lax bid already loads six artists with their portraits, then shows only their names, in one long list with the seven browse links under them. This design puts a row of small picture tiles beside the browse links. Each tile shows a portrait, or a work by that artist when there is no portrait, or the hatched placeholder when there is neither. The name sits under the picture, with one quiet line under the name, for example "Swiss · b. 1956" or "Brand". The browse links keep their words and their order.

- **Which artists.** Staff choose them with the Featured flag they already have in Bid admin. When fewer than six are featured, the row is topped up with makers who have lots on sale or coming up.
- **Not art-only.** Makers, manufacturers, brands and marques are tiles like painters. A work picture shows a watch for a watch brand and a car for a marque.
- **Phone.** The drawer keeps names only, as today. It gets the better-chosen names.
- **Cost.** The tiles are drawn on the server, like the LAX top bar and the lockup. The menu adds no code to lax bid Home, and no picture is requested until the menu opens.

**lax art's Artists menu is not a tile grid.** It is a list of up to eight names with one 4:5 picture beside it, which swaps as the pointer or focus moves down the names (`MegaMenuFeaturedList` in `packages/marketing-ui/src/header/marketing-header-mega-nav.tsx`, Figma `521:7889`). AM1 sets that pattern and a tile row side by side. The recommended tile is the shared artist card (`MarketingArtistCard`) at a new menu size. lax bid, lax shop and lax art already use that card on their artist directories.

## Decisions

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| AM1 | Panel pattern | **Tile row.** Browse links on the left, a row of artist tiles on the right, every artist with a picture at once. | **A:** lax art's pattern, a name list with one picture that follows hover and focus. **B:** keep names only (today). |
| AM2 | Where the tiles sit | Two blocks on one row. On the left, "Browse" with the seven links unchanged. On the right, "Featured artists" with "View all featured" at the end of its heading line, then the tiles. | Tiles above the links (the links drop below the fold of the panel); links split into Browse and Makers columns (changes approved copy). |
| AM3 | How many tiles | 4 from 1024 px, 5 from 1280 px, 6 from 1440 px. Each tile is fixed at 152 px wide with a 4:5 picture (152 × 190). The loader always fetches 6 and CSS hides the extras. | Tiles stretch to fill the width (they grow to 230 px at 1440 and the panel gets tall); always 4. |
| AM4 | Source of the list | The Bid catalogue's own `artist_profile.featured` flag, which staff set in Bid admin › Artists › an artist › Flags. Order: featured, then most public lots, then name. | A new ordered "menu artists" list in Bid admin (a migration plus a staff screen, for six names); the lax shop `featured_artists` placement that lax art uses (a different catalogue). |
| AM5 | Fewer than 6 featured | Top up with artists who have lots on sale or coming up, most lots first, and skip any with no picture at all. A featured artist is never dropped for having no picture: it shows the placeholder. | Featured only, so the row can be short (one tile on test today); today's rule, featured first and then A to Z over everyone, which pulls in artists with nothing on sale. |
| AM6 | Which kinds | Every kind the directory lists: artists, makers, manufacturers, studios, brands, marques. The kind is the line under the name for anything that is not a person. | Artists only (makes lax bid look art-only); a separate Brands row (two rows, a tall panel). |
| AM7 | Picture in a tile | Portrait, else the profile's hero picture, else a representative work shown whole on the work mat, else the **hatched placeholder with initials** (`MediaPlaceholder` with `monogram`, unchanged). This is the lax bid directory card's order. | Work first, then portrait (lax bid Home's order: richer, but the Artists menu then shows works, not people); placeholder whenever there is no portrait (most tiles hatched, see the data section). |
| AM8 | Line under the name | People: nationality and dates, as on the directory card ("British · b. 1971", "Danish · 1902–1979"). Others: the kind's label from the creator-kind registry (`CREATOR_KIND_CONFIG`, for example "Brand", "Marque", "Maker", "Manufacturer", "Coachbuilder"). Nothing when neither is known. One line, cut with an ellipsis. | Name only (lax art's caption); a lot count ("12 lots"), which goes stale within the 5-minute cache. |
| AM9 | Shared component | `MarketingArtistCard` gains `density="menu"`: name as plain link text with no heading element, smaller type, no lift on hover. The tile row is a small server component in `@auction/marketing-ui/header`. Nothing is copied from lax art or from the Bid directory card. | A new `MegaMenuArtistTile` built from the card's parts (a second artist tile to keep in step); a copy inside `apps/web`. |
| AM10 | No Home JavaScript | Only the **tile block** is drawn on the server. The site header renders it and hands it to the interactive bar in the Artists section, as `aside`. The Browse links stay client-rendered from `items`, because their hrefs change with sign-in ("Start a submission" is `/login?next=…` for a visitor and `/selling/new` for a client). The bar lays `items` and `aside` side by side. One click handler on the panel closes the menu for any menu link, the server-drawn tiles included. The tile, picture and placeholder code is already in Home's bundle through the Home artists section. | Draw the whole panel on the server (the Browse links would lose the signed-in href and the close-on-click); pass tile data and let the client draw tiles (new client code on Home); a separate lazy chunk for the panel (a delay on first open). |
| AM11 | Picture loading | Nothing is in the page until the menu opens, so no picture is fetched on page load. When it opens, each picture is a plain server-drawn `<object>` that loads at 384 px wide through the image service (twice the 152 px frame, so it is sharp on 2× screens), never with `priority`. Hidden tiles (`display: none`) are not fetched. | Warm the pictures on hover intent over the trigger (needs client code); fetch them with the page (six images on every page view). |
| AM12 | States | None to show (flag off, empty catalogue, API error, or slower than 1.2 s): the panel is today's plain link list with no "Featured artists" block. 1 to 5 tiles: they sit left-aligned at their normal size, with the heading kept. A picture that fails to load, or has no usable address: the hatched placeholder with initials (portraits and works on the mat alike). | An empty block reading "No featured artists yet" (staff-facing words on a public page). |
| AM13 | Keyboard and screen readers | Reading order: the Browse links, "View all featured", then the tiles. Every link is a menu link, so Down and Up move through all of them, Tab works, and Escape closes and returns to the trigger. Each tile is one link named by the artist's name, with the picture hidden. The row is a list labelled by its heading. | Left and Right arrows for the tile row (a second key scheme inside one panel). |
| AM14 | Phone drawer | No pictures. The Artists group lists the same chosen names first, then the seven browse links, as today. The names travel as plain links on the section (`featuredLinks`), and the lax bid drawer puts them before `items`. | Names after the browse links under a "Featured" label (a change to the shared phone menu); no names at all. |
| AM15 | Light and dark | Theme tokens only: the panel surface, `on-surface` text, `on-surface-variant` for headings and the line under the name, the work mat, and the placeholder's own `auto` tone. The focus ring is the shared `FOCUS_RING` around the whole tile. | — |
| AM16 | How soon a change shows | The menu keeps its 5-minute cache (`CATALOGUE_FETCH_POLICIES.megaMenu`). Saving an artist in Bid admin clears the menu's cache tag, so a new Featured choice shows on the next page load. The build PR confirms the artist save clears the tag and adds it if not. | A shorter cache (more API reads on every page). |

## Why each recommendation

- **AM1.** The ask is pictures and names. Tiles show every chosen artist's picture at once, so a visitor scanning the menu sees the range (a painter, a watch brand, a marque) in one glance. They also work the same with a pointer, a keyboard and a touch laptop.
  - Option A shows one picture at a time and only changes it on hover or focus. On a touch laptop it shows the first picture only.
  - The cost: lax bid's and lax art's Artists menus will differ, and the shared nav needs a small `aside` slot (AM10). Q1 asks whether lax art should follow later.
- **AM2.** The browse links are approved copy and the main way into the directory. Keeping them first and unchanged means nothing a visitor knows moves. The tiles sit beside them, so the panel gets shorter, not taller.
- **AM3.** A fixed tile size keeps the pictures the same at every width, matching the card rails elsewhere, and the panel height stays constant. Counting by width is CSS only.
- **AM4.** The flag already exists, staff already set it, and the API already filters on it. A new list would add a migration and a staff screen for six names.
- **AM5.** One featured artist on test today would make a one-tile row. Topping up with makers who have lots on sale or coming up keeps the row full and useful. Skipping picture-less fill-ins keeps it from becoming a wall of placeholders.
- **AM6.** lax bid sells watches, cars, jewellery and more. Makers and marques in the same row are what stops the menu reading as art-only.
- **AM7.** Portrait first matches the Artists heading and the directory card. The work fallback turns 31 of 33 test profiles into a real picture. The placeholder is the established one, unchanged.
- **AM8.** One short line tells a painter from a marque without a badge. Lot counts would go stale inside the cache window.
- **AM9.** One artist card for the whole family: a menu size is a variant of it, not a new tile to keep in step.
- **AM10.** The header already sends its static parts as server slots. Limiting the slot to the tiles keeps the Browse links' signed-in hrefs and close-on-click exactly as they are.
- **AM11.** Most visitors never open the menu. They should not pay for six pictures.
- **AM12.** The header must never wait on, or show an error from, a catalogue call. With nothing to show, today's menu is a good menu.
- **AM13.** One key scheme for the whole panel, the one every lax bid menu uses now. A tile read twice (picture and name) is noise.
- **AM14.** Pictures in a long phone drawer push Sell and the help links off the screen. Names keep the drawer short.
- **AM15.** Tokens only, so dark mode needs no extra rules.
- **AM16.** The cache is already shared with the rest of the menu. A staff save should show at once, not after 5 minutes.

## What the code does today

**lax bid.** `apps/web/src/lib/marketing/mega-menu-sections.server.ts`:

- `fetchMenuArtists` calls `GET /artists/public?limit=6&offset=0` with the `megaMenu` fetch policy (5 minutes, tag `catalogue-mega-menu`).
- It maps each row to an `ArtistProfile` that has a `portraitUrl`.
- `mergeArtistTeasersIntoSections` then keeps only `{ href, label }` and puts the six names in front of the catalogue links (`mega-menu-catalog.ts`): Browse all artists, Featured artists, Living artists, Historical and deceased, Brands, Marques, Start a submission.
- There is no time limit on the fetch. A failure returns no names.

The desktop menu is `MarketingHeaderMegaNav` (marketing-ui, a client component), wrapped by `HeaderMegaNav`.

- A section with plain `items` renders as one list under its trigger.
- The panel's contents mount only while that section is open (`section ? <MarketingMegaMenuPanelContent/> : null`).
- Keyboard movement and focus-on-open look for `a[data-megamenu-link]` inside the panel.

`SiteHeader` already draws the LAX top bar and the lockup on the server and passes them to the client bar as slots, "so their code is not sent to the browser". AM10 uses the same pattern.

The phone drawer (`BidPhoneMenu` over `MarketingPhoneMenu`) reads the same `sections[].items`. Its code loads on idle through `BidPhoneMenuMount`, so it is not in Home's start-up JavaScript.

**lax art.** `apps/art/src/lib/layout/art-header-nav.composer.ts` reads up to 8 artists from the lax shop catalogue's `featured_artists` placement, and falls back to the newest artists. It gives up after 1.2 s and shows plain nav links. `art-nav.vm.ts` turns each artist into an item with `media`, which `MegaMenuFeaturedList` draws as a name list plus one 224 px 4:5 figure with a caption.

**The shared artist card.** `packages/marketing-ui/src/marketing-artist-card.tsx` is used by the lax bid directory, lax bid Home, lax shop and lax art. It is not a client component. It already has the 4:5 frame, the work mat, the hatched placeholder with initials (`withoutImage="placeholder"`) and a `compact` density for rails. The card's one link is its name (`CardLink`). That link passes extra attributes through, so it can carry `data-megamenu-link`.

## The featured list: what data exists

Checked in code and on the test API on 11 Dec 2026, not assumed.

- **A featured flag exists in the Bid catalogue.** `artist_profile.featured` (boolean, indexed) is set by staff in Bid admin's artist form (Flags section) and shown as a "Featured" badge on the directory card.
- **The API can already filter and order by it.** `GET /artists/browse` accepts `featuredOnly`, `featuredFirst`, `hasUpcoming`, `kinds` and `sort=popular` (most public lots). Its rows include `portraitUrl`, `heroImageUrl`, `workImageUrl` (a representative lot picture), `kind`, `nationality`, `birthYear`, `deathYear` and `lotCount`.
- **`/artists/public`, which the menu uses now, is weaker.** It returns featured first, then A to Z over every approved profile, and carries no work picture.
- **There is no order among featured artists.** No rank column and no editorial list exist in the Bid catalogue. The lax shop `featured_artists` placement belongs to the lax shop catalogue (shop-api), not lax bid.
- **Test data today.** 33 public profiles:
  - kinds: 22 artist, 5 maker, 3 manufacturer, 2 studio, 1 printer, and no brands or marques yet;
  - 1 featured;
  - 2 with a portrait;
  - 31 with a work picture.

  The current menu shows the one featured profile and then the first five names A to Z, of which four have no picture.

What this means for the design:

- A tile row fed by portraits alone would be almost all hatched placeholders. With the work picture (AM7) and the top-up rule (AM5), test shows six real pictures.
- Staff need to set the Featured flag on a few profiles before launch, across departments (Q3).

## Layout

The panel keeps today's shelf: full-bleed surface under the header, 24 px top and bottom padding, the page gutter (40 px from 1024 px), and content up to the 1440 px container. The Browse block keeps its 20 px line and 12 px gap. Headings ("Browse", "Featured artists") use the column-heading style already in the shared mega menu: label font, 12 px, semibold, `on-surface-variant`.

| Width | Browse block | Gap | Tiles | Tile row width | Panel height |
|---|---|---|---|---|---|
| 1024 | 200 px | 48 px | 4 × 152, 16 px gaps | 656 px | about 320 px |
| 1280 | 220 px | 64 px | 5 × 152, 24 px gaps | 856 px | about 320 px |
| 1440 | 240 px | 64 px | 6 × 152, 24 px gaps | 1032 px | about 320 px |

The Browse block's seven links run to about 296 px with the heading, and the tile block to about 300 px. The two blocks end level, so the panel is no taller than today's single list (about 500 px with 13 lines).

The panel starts at the page gutter, not under the trigger, as lax art's column and picture panels do. "View all featured" goes to `/artists/featured`.

**Tile.**

- Picture: 152 × 190 frame, the shared card frame, a portrait cropped to cover, or a work shown whole on the work mat with 7% padding.
- Under it, 8 px down, the name: label font, 14/20, medium, `on-surface`, up to 2 lines.
- Then the second line: 12/16, `on-surface-variant`, 1 line.
- Hover: the picture zooms slightly, as on every card (kit `hover-press.css`), and the name underlines. There is no lift inside the menu.
- Focus: the ring goes round the whole tile.

## States

| State | What shows |
|---|---|
| 6 or more to show | Full row (4, 5 or 6 by width). |
| 1 to 5 to show | That many tiles, left-aligned, normal size; heading and "View all featured" stay. |
| None (artists switched off, empty catalogue, API error, slower than 1.2 s) | Today's plain list of the seven browse links under the trigger. No empty message. |
| First open, pictures still arriving | Each frame shows the hatched placeholder with initials, static, until the picture arrives and covers it. There is no shimmer and no fade, because both need client code. Names and lines show at once. |
| Picture fails to load | The browser keeps the content inside the picture's `<object>`: the hatched placeholder with initials, the same as everywhere. A work shows it on the full frame in place of the mat. |
| Long name | Two lines, then an ellipsis; the tile keeps its width. |
| Signed in | The tiles are the same for everyone: session-free and cacheable. The Browse links restore their signed-in hrefs on the client, as today. |

The 1.2 s limit is new for lax bid and matches lax art. Today a slow catalogue call would hold the header.

## Keyboard and screen readers

- The Artists trigger is unchanged: a button with `aria-expanded`, opened by click, hover intent, Enter, Space or Down. Down focuses the first link, "Browse all artists".
- Every link in the panel carries `data-megamenu-link`, the tiles included, so Down and Up step through: the seven browse links, "View all featured", then the tiles left to right. Tab follows the same order.
- Escape closes the panel and returns focus to the trigger, as today.
- Markup:
  - the panel `section` stays labelled "Artists";
  - each block has an `h3` heading ("Browse", "Featured artists"), as the existing column panels do;
  - the tiles are a `ul` labelled by its heading (`aria-labelledby`).
- Each tile is one link (`CardLink`) whose name is the artist's name. The picture is hidden from assistive tech, as on the directory card, so the name is not read twice. The second line is plain text after the link.
- Reduced motion: no zoom on hover. The panel's own open motion already respects it.

## Light and dark

Only theme tokens, so both schemes come for free:

| Part | Token |
|---|---|
| Panel | `--color-surface` |
| Text | `on-surface` |
| Headings and the second line | `on-surface-variant` |
| Panel border | `nav-border` |
| Work mat | `--color-work-mat` (falls back to `surface-container-low`) |
| Placeholder | its `auto` tone |

The mockup shows both schemes at 1440.

## Zero Home JavaScript

The budget is `apps/web /(marketing)/(home)/page` at 399.7 KB gzip (`scripts/route-js-baseline.json`). The target is no change at the 0.1 KB the baseline records. These parts keep it there:

1. **Server-drawn tile block.**
   - `loadCachedMegaMenuSections` (server-only) builds the tile data.
   - `SiteHeader` (a server component) renders the tile block (heading, "View all featured", the tiles) and attaches it to the Artists section as `aside`.
   - React serialises that element tree into the page data, not into JavaScript.
   - The Browse links stay in `items` and are drawn by the client bar as today, so the sign-in href rewrite (`restoreMegaMenuAuthedHrefs`) keeps working.
2. **A small branch in the client bar.** When the open section has an `aside`, `MarketingMegaMenuPanelContent` puts a "Browse" heading over the `items` list and the `aside` beside it, in the page gutter. A single `onClick` on the panel closes the menu when the click lands on any `a[data-megamenu-link]`. Today each list link has its own handler; a server-drawn link cannot have one. That is a few dozen bytes in a module Home already loads. The PR measures the route before and after. If the rounded figure moves, the PR does not merge; it comes back with the measurement.
3. **No new client modules.** `MarketingArtistCard` is a server component and draws no client motion code; the directory grid and its scroll reveal live in their own file. The pictures are plain `<object>` elements with a `MediaPlaceholder` inside, so `MediaImage` is not used and nothing new ships.
4. **No picture on page load.** The panel's contents are not in the page until Artists opens, so the picture elements do not exist and nothing is fetched. There is no `priority` and no preload.

The page data grows by about 1.5 KB gzip for six tiles. That is HTML weight, not JavaScript, and is the same order as the six names already sent.

## Phone drawer

No change in look. The drawer keeps names only, in today's place at the top of the Artists group, followed by the seven browse links. The names now come from the same chosen list as the desktop tiles (AM4, AM5). For this, the section carries the names as plain links (`featuredLinks`). The lax bid drawer puts them before `items`; the desktop bar ignores them and shows the tiles from `aside`. The drawer's code loads on idle, so even a later change there does not touch Home's budget.

## Open questions (with the default we will use)

1. **Should lax art move to the same tile row?** Default: no. lax art follows its Figma (`521:7889`), and this design leaves it as it is. If you want the two menus identical, that is a Figma change first.
2. **Do staff need to set the order of featured artists?** Default: no. Featured, then most lots, then name. Add a rank only if staff ask for it.
3. **Department balance.** Should the row hold at most two or three from one department? Default: no automatic rule. Bid admin's Featured flag gets a help line: "Shown in the Artists menu. Pick a mix across departments."
4. **"Start a submission" in the Artists menu.** It repeats the Sell menu. Default: keep it. Changing the browse links is outside this design.
5. **A "Featured" badge on each tile?** Default: no. The block heading already says it.
6. **Top up when few are featured (AM5), or show featured only?** Default: top up.

## PR plan

1. **Menu data (apps/web).**
   - Replace `fetchMenuArtists` with a loader over `GET /artists/browse`: featured (`featuredOnly`, `sort=popular`, limit 6), then the top-up (`hasUpcoming`, `sort=popular`, limit 12, skip picture-less and duplicates), with a 1.2 s cap.
   - Return a small view model: name, href, picture (kind and URL), second line.
   - Feed the names to the drawer as `featuredLinks` (the drawer puts them before the browse links, as today).
   - Confirm the artist save in Bid admin clears the menu tag, and add the help line on the Featured flag.
   - Unit tests for order, top-up, picture choice and the second line.
2. **Shared parts (marketing-ui).**
   - `MarketingArtistCard` `density="menu"`.
   - A server-safe `MarketingMegaMenuArtistRow` (heading, "View all", labelled list, 4/5/6 by width).
   - `aside?: ReactNode` on `MarketingMegaNavSection`: the client bar shows "Browse" over `items` with the `aside` beside it, and one panel click handler closes the menu for every menu link.
   - Tests for markup, `data-megamenu-link`, labels, the hidden pictures, and close-on-click for a server-drawn link. lax art is unchanged.
3. **lax bid panel (apps/web).**
   - `SiteHeader` draws the tile block on the server and attaches it as `aside`.
   - Remove the teaser merge; the drawer reads `featuredLinks`.
   - Route-JS check at 399.7 KB.
   - Screenshots at 1024, 1280 and 1440 in light and dark, and the 375 drawer.
   - Every state above: full, few, none, broken picture, long name, keyboard focus.

PRs 1 and 2 can run in parallel. PR 3 needs both.
