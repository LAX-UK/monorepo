# LAX Bid home page: choosing what it features (design for approval)

LAX Bid (London Auction Xchange LTD). Bid admin only, plus two subtitle lines on the public home page. Rows A to I are built. Written against `main` on 9 Dec 2026.

Direction already set: **featuring stays per sale.** There is no global "featured across all sales" list. It would be a second source of truth, it would go stale when sales end, and it would undo the department balance the home page keeps. Everything below works through each sale's own featured lots (`sale.featured_lot_ids`, at most 12, ordered) and the home pins (`sale.home_pin_order`, at most 3).

## In short

Staff choose what the home page shows in one place today: each sale's Cover tab. They cannot see the result without opening the public page, they cannot tell why a lot is (or is not) on it, and they cannot feature a lot from the lot lists where they spend their day. Pins move the hero but do not change which sales the "Bid now" and "Highlights" lots come from.

This design adds four things:

1. **A preview in Settings › Home page.** It shows what the home page shows now, section by section, with each lot's origin ("Winter Evening · featured #2") and a link to each sale's featured lots. It is built by the same code that builds the public page, so it cannot drift.
2. **"Feature on home" where staff already work.** The action sits on the lots list, the sale's Lots tab and the lot page, and rows show a "Featured #n" badge. The cap, the permission and the write path are the Cover tab's own.
3. **Pin order leads the lot mix.** Pinned sales, in pin order, take the first turns in "Bid now" and "Highlights". The department cap still applies.
4. **Quiet warnings.** The Cover tab and the preview say when a featured lot cannot show, and why. The public page keeps skipping such lots silently, as it does today. Nothing is removed from a staff list without a staff action.

## Decisions

Each number matches the section of the same number below.

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| 1 | Where the preview lives | A "What the home page shows now" section at the top of Settings › Home page, above the selling picture. | A new Bid admin page "Home page preview"; a panel on the Cover tab (shows one sale only, not the page). |
| 2 | How the preview stays true | Move everything in `getHomeData` that does not depend on the viewer into one async function, `buildHomeComposition(now)`, that the public page and the preview both call. The lot pool returns its reasons from the same pick. A parity test compares lot ids per section. | Re-run the builders separately in an admin route (two code paths that drift); render the public page in an iframe (no origins, no warnings, slow). |
| 3 | Preview freshness and cost | The same anonymous reads as the public page, through the same 60-second home cache. No session, watchlist or For you reads. It shows "Built at Wed 23 Dec, 14:32 GMT" and a Refresh button. | Uncached reads on every load (fresher by up to a minute, at the cost of a full home read per visit). |
| 4 | Lot origin labels | One label per lot from a closed list: featured #n, catalogue order, picked for department balance, top lot by bid, cover photograph, sold price. | Free-text reasons; no labels (staff cannot tell featured from fallback). |
| 5 | Where "Feature on home" appears | The row menu of the lots list and of the sale's Lots tab, and the lot page's overflow menu. | Lot page only; a bulk action (see Q5). |
| 6 | Shared write path | Two single-lot operations (add, remove) beside the Cover tab's full-list save, all in `SaleCoverService` and all through one domain function, `featuredLotsChange`. Every write is compare-and-set on the stored list, so concurrent edits are refused, not overwritten. | The lot action reads the list and sends a full replacement (races with an open Cover tab); a separate featured-lots service (two places for one rule). |
| 7 | Stale ids in the stored list | The single-lot operations check only the lot they touch and leave other entries alone. Stale entries still count toward 12. The Cover tab offers "Remove lots no longer in this sale" as one explicit press. | Prune stale entries on every write (removes staff picks without saying so); refuse every single-lot change until the list is clean. |
| 8 | "Featured #n" badge | A neutral badge beside the status badge on desktop. On a phone it becomes a text segment in the line under the title, so a row never carries more than two badges. | A segment in the title line at every width; a star icon with no number. |
| 9 | Undo | A toast with Undo for 10 seconds after "Feature on home" and "Remove from home", as for other reversible list changes. | A confirm dialog first (slower; the change is cheap to reverse). |
| 10 | Pin order in the lot mix | Pinned sales of the right status take the first turns, in pin order, before the 4-sale cut. The rest follow in today's order. | Pins only lead the hero, as today; pins weigh more (two lots per turn). |
| 11 | Public subtitles | "Bid now": "From the sales open for bidding". "Highlights from coming sales": "From the sales coming up". Today's lines say "closing soonest first" and "opening soonest first", which pins would make untrue. | Keep the old lines when no pin applies and switch when one does (two strings to test, and the line would change from hour to hour). |
| 12 | Invalid picks on the public page | Skipped silently, as today, by the predicate each section already uses. They never throw and never leave a gap. | Hide the whole section when a pick is invalid; fill the gap with a placeholder. |
| 13 | Warnings | Each warning comes from the real eligibility predicate of the section concerned. They show as one quiet Notice above the featured list, a line under each affected row, and the same lines in the preview. | A banner across the admin (too loud); a daily email (too late). |

## What the code does today

**Where staff choose.** Bid admin › Sales › a sale › Cover (`apps/web/src/components/admin/sale-cover/`).

- `FeaturedLotsEditor` keeps up to 12 lots (`SALE_FEATURED_LOTS_MAX`, `packages/types/src/sale-cover.ts`) in order: drag, keyboard move, remove, and an "Add a lot" picker. When full, the picker reads "12 is the most. Remove one to add another." The server refuses a 13th with "Feature at most 12 lots." (`apps/api/src/services/sale-cover/sale-cover.service.ts`). Those are two strings for one rule.
- `HomeControls` pins the sale to the home hero (max 3, `SALE_HOME_PINS_MAX`). Its hint reads "Position 2 of 3. Live sales lead, then this order."
- The whole tab saves through `adminSaveSaleCoverAction` (`apps/web/src/lib/actions/admin-sale-cover.ts`), which sends the full featured list to `PATCH /admin/sales/:saleId/home`. That is last write wins.
- A featured id whose lot has left the sale is drawn as "This lot is no longer in the sale. Remove it so the list can be saved." `featuredLotsRefusal` (`packages/domain/src/sale-home.ts`) checks every id in the list on each save.
- Reading needs sales read access. Changing anything needs `SALES_ACCESS` (`requireSalesAccess` on the API, `denyUnlessAdminCapability(SALES_ACCESS)` on the action). The save clears the home cache (`revalidateAdminSaleDetail` → `revalidateCatalogueCache`, which includes `CATALOGUE_HOME_TAG`) and the `/` path.

**What the featured list drives.** Each section has its own rule:

| Place on the home page | How a sale's lots are chosen | Featured lots | Fallback with nothing featured | Who may show (predicate) |
|---|---|---|---|---|
| Cover slide plate | `pickCoverLeadLot` (`lib/marketing-cover/cover-lead-lot.ts`) | The first featured lot with a photograph | Top lot by current bid, opening bid or sold price | `hangLotPhoto` |
| Cover detail | `coverSlotAssets.default.lotId`, when the cover is a crop of a lot photograph | Not used | Not used | the cover slot |
| Wall ("In this sale") | `pickHangLots` (`lib/hang/hang-selection.ts`) | Lead the wall, in order, **only when at least 2 can hang** | Top lots by price | `hangLotPhoto` |
| Bid now / Highlights | `pickLotPool` (`lib/home-sections/lot-pool.ts`) | Head each sale's queue (`catalogueOrder`) | Catalogue order (lot number) | `isPreviewableLot` |
| Coming up strip | `buildLotStrip` (`lib/home-sections/lot-strip.ts`) | Lead the strip | Highest low estimate, then lot number | its own filter: public, active or scheduled, has a photo |
| Selling band | `homeSellingImages` (`lib/home-sections/build-home-sections.ts`) | Lead the coming sale's pictures | Catalogue order | active or scheduled |

**Read limits.** `getHomeData` (`apps/web/src/components/sections/home/get-home-data.ts`) reads 12 scheduled or live sales by start date and 12 ended sales. `getHomeHangSales` reads up to 100 lots per sale in the API's default order, newest catalogued first (`createdDesc`). A featured lot outside those 100 is never seen. Every read goes through `CATALOGUE_FETCH_POLICIES.home`, cached for 60 seconds under `CATALOGUE_HOME_TAG`.

**Item 3: the order of sales in the lot pools.**

- `resolveHomeState` (`packages/domain/src/home-state.ts`) returns `liveSaleIds` by soonest close and `comingUpSaleIds` by soonest start, with sale id as the tie-break.
- `lotPoolSaleIds` (`get-home-data.lot-pool.ts`) feeds "Bid now" `liveSaleIds.slice(0, 4)` and "Highlights" `comingUpSaleIds.slice(0, 4)`. `pickLotPool` then takes one lot from each sale in turn, in that order, with at most 3 per department while other departments still have lots, in whole rows of 4, at most 8.
- **Pins play no part in either order.** They do only three things:
  - They choose the lead among live sales (`pickLive`). Since PR H, when several live sales are pinned, **pin 1 leads** (the first pinned live sale in pin order); with no pinned live sale, the sale that closes soonest leads.
  - They add slides to the cover (`coverSaleIds`: the lead, then pinned live sales, then pinned scheduled sales in pin order, up to 3).
  - Through the cover, they reach the pool only indirectly: lots the cover and wall claim are left out of it.
- A pinned sale that is 5th or later by close or start time gives no lots to the pool at all. A pinned sale outside the 12 sales read is not seen by any section (before PR I).
- So pins do **not** already lead the lot mix. Item 3 stays.

**What the public page does with invalid picks.** Every section filters with its own predicate before it orders, so a withdrawn, ended, unphotographed, unpublished or foreign lot in a featured list is skipped. The page never throws, and it never shows a gap. Staff are told nothing.

**Settings › Home page** (`apps/web/src/app/admin/(platform)/settings/home-page/page.tsx`) holds only the selling band's still picture. Its description says "Covers, featured lots and pins are set on each sale."

## 1. Home page preview

### What staff see

A new first section on Settings › Home page, above the "Selling picture" setting. It uses the kit `Section`.

- **Title:** "What the home page shows now"
- **Description:** "Built from the same data as the public page. Featured lots and pins are set on each sale's Cover tab."
- **Header line (muted, `StaffDate`):** "Built at Wed 23 Dec, 14:32 GMT · Home page state: Live" (the house date style). Its tooltip reads "The home page reuses what it read for up to a minute, so a change can take that long to show."
- **Action:** a secondary `StaffButton`, "Refresh". It runs `router.refresh()`, shows the loading state at its own width, and keeps the section in place.

The state names staff see: Live, Just ended, Coming up, Recent results, Between seasons (from `HomeState`: `live`, `justEnded`, `upcoming`, `recentResults`, `betweenSeasons`).

Below the header, one block per part of the page, in page order: the cover, then the wall or "Also live", then the sections of `HOME_SECTION_ORDER` that have something to show.

| Block | Shows | Per sale link |
|---|---|---|
| Cover | One row per slide: slide number, sale title and status, the lead lot (thumbnail, "Lot 12 · Title") with its origin | "Edit featured lots" |
| In this sale (wall) | Up to 12 lot rows with origins. When fewer than 2 featured lots can hang, a muted line reads "Featured lots lead the wall only when 2 or more can hang. This wall uses the top lots by bid." | "Edit featured lots" |
| Also live | One row per sale: title, close line | "Edit featured lots" |
| Bid now / Highlights from coming sales | The 4 or 8 lots in page order, each with its origin. Under them, a muted line names the sales they came from, in turn order: "Turns: Winter Evening (pinned 1), Watches & Jewellery, Motor Cars". | One link per sale named in the turns line |
| Coming up | One row per sale: title, when, and one line naming the picture source ("Picture: the sale's cover.", "Picture: lead lot, Lot 3 · Winter Orchard (featured #1)." or "(highest opening bid)"). The lot strip no longer exists (CU7), so there are no thumbnails and no strip line. | "Edit featured lots" |
| Recent results, Notable results, Departments, Artists, Selling, Alerts, From LAX and the press | One line each: "Shown · 3 sales", "Shown · 8 lots", "Not shown: nothing to show". Lot rows appear only for Notable results (origin: sold price). | none |
| For you | One line: "Shown to signed-in buyers, different for each person. Not previewed." (the "For you" heading already says whose) | none |

**Lot row** (kit list row, the same anatomy as `FeaturedLotRow` in the Cover tab):

- a 40px `StaffPicture`, or the kit's "No photos yet" mat;
- the label "Lot 12 · Harbour at First Light", truncated on one line;
- the origin, muted, on the second line.

**Origin labels** (decision 4). Exact copy; `{sale}` is the sale title.

| Origin | Label | When |
|---|---|---|
| `featured` | "{sale} · featured #2" | The lot is in the sale's featured list at position 2 and the section took it from there |
| `catalogue` | "{sale} · catalogue order" | Pool or selling band, not featured |
| `balance` | "{sale} · picked for department balance" | The pool passed over an earlier lot in this sale's queue because its department had its 3, or the cap gave way and this lot's department had the fewest |
| `topByBid` | "{sale} · top lot by bid" | Cover plate or wall fallback |
| `coverPhoto` | "{sale} · cover photograph" | The cover is a crop of this lot's photograph |
| `soldPrice` | "{sale} · sold price" | Notable results, results wall |

**Why a featured lot is missing.** Under each sale's lot rows in the block where staff would expect it, the preview lists any featured lot that did not appear, with the reason. These are the only reasons the code can produce:

- "Featured #3 is on the cover" (claimed earlier on the page);
- "Featured #5 is on the wall";
- "Featured #4 was left out to keep departments balanced (3 Watches already shown)";
- "Featured #6 was left out to make whole rows of 4";
- "Featured #2 cannot show: withdrawn" (and the other section 4 reasons);
- "Featured #2 is in another lots section" (the lot is in Bid now, so Highlights does not repeat it);
- "Featured #7 was not reached: this section holds at most 8 lots";
- "Winter Evening is 5th in turn order; only the first 4 sales give lots." (the sale joins the block, with its link, but takes no turn);

Each fact is said once on the page: a lot that cannot show, or sits on the cover, is named in the first block that lists it, and the sale's warnings leave out the lots a block already names. Under a block with several sales the lines sit under each sale's title. A featured lot the public page does not return reads "cannot show: not on the public browse read (removed, not published, or closed)": the preview reads only what the public page reads, so it cannot tell a removed lot from an unpublished one, and the Cover tab (which reads every lot) says which.

**Sale link.** The link reads "Edit featured lots" for staff with `SALES_ACCESS`, and "View featured lots" for read-only staff. It goes to `/admin/sales/{id}/cover#featured-lots`. This design adds the `featured-lots` anchor to the Cover tab's "Featured lots" section.

**Warnings.** Each sale's section 4 sale-level sentence shows under its first block, in the same words as the Cover tab, as muted lines (decision 13: quiet, not a boxed `Notice` per sale). The turns line sits under the lot rows.

### States

| State | What shows |
|---|---|
| Loading | `loading.tsx` draws the kit skeleton for the section (`SectionSkeleton` body `blocks`): a header line and three blocks of 4 row skeletons. The selling-picture setting below keeps its own skeleton. |
| Built | As above. |
| Some sales could not be read | The public page then shows the neutral cover (`neutralHomeCover`). The preview shows the same, with a warning `Notice`: "Some sales could not be read, so the home page shows its plain cover. Try Refresh in a minute." |
| Preview failed | An inline `Notice` (warning): "The preview could not be built. The home page itself is not affected." It has a "Try again" button. The selling-picture setting still loads. |
| Nothing to show | Between seasons with no lot sections: the cover block, then "No lot sections show now. The home page is between seasons." |
| No pins, nothing featured | Normal blocks. Every origin is a fallback, and each sale carries the "No lots featured" warning. |
| No permission | The page already requires sales read access (`requireAdminCapability(SALES_READ_ACCESS, ...)`), and other roles get the kit access page (PRM-1). Read-only staff see the whole preview with "View featured lots" links (PRM-3). |
| Cap reached | Not applicable: the preview changes nothing. |

### Layout

- **1440, light and dark:** `FormPage` width. Lot rows run in two columns inside each block (`sm:grid-cols-2`). The header line and Refresh sit on one row.
- **375:** one column. Refresh stays beside the section title, in the kit `Section` action slot. Origins wrap to a second line and are never truncated. The sale link sits under its rows as a 44px target.
- **Colours:** staff tokens only (`text-staff-muted`, `bg-staff-sunken` and the like). No public-page styles and no navy outside the kit's own use. Warnings use the kit `Notice` tones.

### Data: one composition, two callers (decision 2)

`getHomeData` does not read everything first and compose afterwards. The home state decides which sales' lots are read. The cover's plate colours are worked out midway (`getHomeCover`, from each plate lot's blur preview). Artist names and the selling still are read after the lots are allocated. The split therefore keeps that order and moves it whole, rather than separating reads from composition:

- **`buildHomeComposition(now)`** (new, `components/sections/home/build-home-composition.ts`, `server-only`): everything `getHomeData` does today except the two viewer reads (session and watched lots), in the same order and through the same fetchers. That covers:
  - the sales reads;
  - the home state;
  - the lots reads;
  - the extras;
  - the cover with its plate colours;
  - the hang plan;
  - the allocation;
  - Also live;
  - the artist names;
  - `buildHomeSections`, with the staff still when needed.

  It returns the page parts `HomePageData` is made from, plus a `trace` (below). Its reads are the public, anonymous ones, so the preview can never show a draft sale or an unpublished lot that the public page would not.
- **`getHomeData`**: reads the viewer (session, watched lots) in parallel with `buildHomeComposition(new Date())`, then returns `HomePageData` exactly as today. Its `cache()` wrapper stays.
- **`getHomePagePreview()`** (new, `components/admin/home-page/get-home-page-preview.server.ts`, `server-only`): calls `buildHomeComposition(new Date())`, then `explainHomePage(composition)`, and returns the shape below.

Provenance comes out of the same pick and is never recomputed afterwards:

- `pickLotPool` becomes a wrapper over `pickLotPoolTraced`, which returns `{ lots, reasons }`. `takeInTurn` records, for each lot it takes, whether it took the head of the queue or passed over earlier lots for the department cap. It also records every featured lot it did not take, and why: cap, row trim, or not reached. The public page calls `pickLotPool`, so its output is unchanged.
- `allocateHomePageLots` already knows which slot claimed each lot. `buildHomeComposition` keeps that map (`claimedBy: Map<lotId, "hero" | "hang" | "rail" | "notable">`) instead of dropping it.
- The other labels are facts about the placed lots: position in `featuredLotIds`, the cover slot's `lotId`, and the section's fallback rule. `explainHomePage` reads them from the composition. It does not run any builder again.

```ts
// apps/web/src/lib/admin/home-page/home-page-preview.ts
export type LotOrigin =
  | { kind: "featured"; rank: number }
  | { kind: "catalogue" | "balance" | "topByBid" | "coverPhoto" | "soldPrice" };

export type PreviewLot = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  image: string | null;
  saleId: string;
  saleTitle: string;
  origin: LotOrigin;
};

export type MissingFeatured = {
  saleId: string;
  saleTitle: string;
  lotId: string;
  rank: number;
  reason:
    | { kind: "claimed"; by: "cover" | "wall" | "lots" }
    | { kind: "departmentCap"; department: string }
    | { kind: "rowTrim" }
    | { kind: "notReached"; limit: number } // the pool holds at most 8 lots
    | { kind: "saleNotReached"; turn: number }
    | { kind: "cannotShow"; issue: FeaturedLotIssue }; // section 4
};

export type PreviewBlock = {
  id: "cover" | "wall" | "alsoLive" | HomeSectionId;
  heading: string; // the public heading, e.g. "Bid now"
  shown: boolean;
  summary: string | null; // "Shown · 3 sales"; null for lot blocks
  lots: PreviewLot[];
  sales: { saleId: string; title: string; turn?: number; pinned?: number }[];
  missing: MissingFeatured[];
};

export type HomePagePreview = {
  builtAt: string; // ISO; composition time
  state: HomeState;
  salesReadFailed: boolean;
  blocks: PreviewBlock[]; // page order
  warnings: SaleFeaturedWarnings[]; // section 4
};
```

No API change. The preview is a server function in the web app, called from the settings page.

### Cost

A preview load makes the same reads as one anonymous home render, through the same 60-second `CATALOGUE_FETCH_POLICIES.home` cache. A load within a minute of a public visit is served mostly from that cache. The artist names come through the same cached resolver. The plate colours are decoded locally from blur previews already in the lot data and cached in memory. A preview load reads no session, no watched lots and no For you data.

### Files

- New: `components/sections/home/build-home-composition.ts`, `lib/admin/home-page/home-page-preview.ts` (types, `explainHomePage`, origin copy), `components/admin/home-page/get-home-page-preview.server.ts`, `components/admin/home-page/home-page-preview.tsx`.
- Changed:
  - `components/sections/home/get-home-data.ts` (becomes thin);
  - `components/sections/home/get-home-data.lot-pool.ts` (keep the claim map);
  - `lib/home-sections/lot-pool.ts` (`pickLotPoolTraced`);
  - `app/admin/(platform)/settings/home-page/page.tsx` and its `loading.tsx`, plus the page description, which becomes "What the home page shows now, and choices that belong to no sale. Covers, featured lots and pins are set on each sale.";
  - `components/admin/sale-cover/featured-lots-editor.tsx` (the `featured-lots` anchor).

### Tests

- **Parity (the key test):**
  - **Fixtures:** each of the five home states. A live state with 2 and with 3 live sales. A mixed-department pool (paintings, watches, cars, jewellery). A sale with no featured lots. A sale with 1 featured lot. A featured withdrawn lot.
  - **Check:** for every fixture, the lot ids of every preview block equal, in order, the lot ids the public page renders from `getHomeData` for the same stubbed reads and `now`.
  - **Where:** `build-home-composition.test.ts`, with the fetchers stubbed.
- `pickLotPool(input)` equals `pickLotPoolTraced(input).lots` on the existing `lot-pool.test.ts` cases, plus reason cases: head of queue, passed over for the cap, cap gave way, row trim, sale not reached.
- `explainHomePage` gives each origin label and each missing reason.
- Component tests for the preview: every state in the table above. Read-only staff get "View featured lots". The section has no inputs.
- Screenshots at 1440 and 375, light and dark: live with 2 sales, upcoming, between seasons, the preview failure.

## 2. Feature a lot from where staff work

### Where it appears

The action appears only for staff with `SALES_ACCESS`, the Cover tab's edit right, and only when the lot belongs to a sale. Other roles never see it (PRM-1).

| Surface | Action | Badge |
|---|---|---|
| Lots list (`/admin/lots`), row `…` menu | "Feature on home" or "Remove from home" | "Featured #2" |
| Sale › Lots tab, row `…` menu | same | same |
| Lot page, "More lot actions" overflow | same | "Featured #2" beside the status badge in the header, linked to the sale's `#featured-lots` |

The menu item has no hint line: the kit's `OverflowAction` has none, and the toast names the sale and the place in its list. For a lot whose sale has a long title, the toast's sale name wraps; it is never cut.

### Copy and states

| State | What shows |
|---|---|
| Can feature | Menu item "Feature on home". |
| Already featured | Menu item "Remove from home". The badge "Featured #n" shows. |
| Cap reached | "Feature on home" is drawn disabled with a reason (PRM-2, `disabledReason`, still focusable): "12 is the most. Remove one to add another." This is the same sentence as the Cover tab's picker. One shared constant, `FEATURED_LOTS_FULL`, now holds it, and the server's refusal message is changed to it too. |
| Lot in no sale | No item. |
| Sale ended or cancelled | No item. Featuring only matters while a sale can be on the home page. The Cover tab still holds the list. |
| Lot cannot show on the home page now (section 4 issue) | Allowed, exactly as the Cover tab allows it. The success toast adds the reason: "Lot 12 featured in Winter Evening (#5). It will not show on the home page until it has a photo." |
| In progress | The menu closes and the badge shows at once (optimistic, FBK-3). The row's menu item is busy until the server answers. |
| Done | A toast with Undo for 10s: "Lot 12 featured in Winter Evening (#5)" or "Lot 12 removed from Winter Evening's featured lots". Undo runs the opposite operation. |
| Refused: cap reached meanwhile | The badge reverts, and an error toast reads "Lot 12 was not featured: 12 is the most. Remove one to add another." |
| Refused: list changed elsewhere | The badge reverts, and an error toast reads "Lot 12 was not featured: the featured lots changed while you were saving. Try again." It has a Reload action. |
| Refused: lot moved to another sale | The badge reverts, and an error toast reads "Lot 12 was not featured: it is no longer in Winter Evening." |
| No permission (server 403) | An error toast reads "Your role can't change featured lots." This happens only if a role changes mid-session. |
| Read-only staff | No action. The badge still shows. |

**Badge (decision 8).**

- The kit `StatusBadge` with the neutral tone and its default neutral cue. CRF-8 calls this a tag: it states a fact, not a domain state. The kit has no `Tag` component yet. If one is added, the badge moves to it.
- **Text:** "Featured #2".
- **Desktop:** it sits beside the lot's status badge (2 badges at most).
- **375 stacked rows:** the status badge keeps the badge slot, and "Featured #2" joins the line under the title as a segment ("Lot 12 · Ada Lovelace · Featured #2").
- It shows while the sale is draft, scheduled or live. It is hidden once the sale has ended or been cancelled, when it no longer means anything on the home page.

**Cover tab with a draft open.** The Cover tab keeps a draft. If the list changes underneath it, the next Cover save is refused with 409 (decision 6). A `Notice` above the featured list then reads "The featured lots were changed elsewhere since you opened this page. Reload to see them; your other changes are kept until you leave." It has a "Reload featured lots" button, which re-reads `view.home.featuredLotIds` into the draft and keeps the other draft fields (FBK-5).

### Data and API (decision 6)

**One domain function, in `packages/domain/src/sale-home.ts`:**

```ts
export type FeaturedLotsChange =
  | { kind: "replace"; lotIds: readonly string[] }
  | { kind: "add"; lotId: string }
  | { kind: "remove"; lotId: string };

/**
 * The featured list after a change, or why it is refused. "replace" checks every id, as today.
 * "add" checks only the lot it adds (in the sale, not already there, room under the cap);
 * stale entries already stored are kept and still count toward the cap. "remove" never refuses.
 */
export function featuredLotsChange(
  current: readonly string[],
  change: FeaturedLotsChange,
  lotIdsInSale: ReadonlySet<string>,
): Result<string[], FeaturedLotsRefusal>;
```

`featuredLotsRefusal` stays as the "replace" branch. `add` of a lot that is already featured is a no-op success, so a double click is harmless.

**One service and one repository write:**

- `SaleCoverService.updateHome`, when given featured ids, calls `featuredLotsChange(current, { kind: "replace" })`.
- The new `featureLot(saleId, lotId)` and `unfeatureLot(saleId, lotId)` call it with `add` and `remove`.
- All three write through one new repository method:

  ```ts
  setFeaturedLots(saleId: string, next: string[], expected: readonly string[]): Promise<boolean>
  ```

  It runs `UPDATE sale SET featured_lot_ids = $next WHERE id = $saleId AND featured_lot_ids = $expected`, a compare-and-set. It returns false when no row matched.
- `add` and `remove` re-read the list and retry once on a false. After that they return 409 `featured_lots_changed`.
- `replace` takes `expected` from the request when given, and does not retry.
- The existing check constraint `sale_featured_lot_ids_max` (at most 12) stays as the backstop.

**Routes** (`apps/api/src/routes/admin/sale-cover.routes.ts`, both with `requireSalesAccess`):

- `PUT /admin/sales/:saleId/featured-lots/:lotId` returns `{ data: { featuredLotIds: string[], rank: number } }`.
- `DELETE /admin/sales/:saleId/featured-lots/:lotId` returns `{ data: { featuredLotIds: string[] } }`.
- **Errors:**
  - 404 `sale_not_found`;
  - 422 `lot_not_in_sale`;
  - 422 `featured_lots_invalid` (`too_many`, message `FEATURED_LOTS_FULL`);
  - 409 `featured_lots_changed`.
- `PATCH /admin/sales/:saleId/home` takes an optional `expectedFeaturedLotIds` (`updateSaleHomeBodySchema`), accepted only alongside `featuredLotIds`. When given, a mismatch returns 409 `featured_lots_changed`. The Cover tab sends it whenever it sends `featuredLotIds`. A save that changes only the subtitle or deadline sends neither, so it is never refused for a featured-list change. Other callers keep working unchanged.

**Web:**

- `adminFeatureLotAction(saleId, lotId)` and `adminUnfeatureLotAction(saleId, lotId)` in `lib/actions/admin-sale-cover.ts`, with the same capability check and the same revalidation as the Cover save, plus `/admin/lots` and `/admin/lots/{id}`.
- One hook, `useFeatureOnHome()` (`components/admin/lots/use-feature-on-home.tsx`), returns the menu item, the badge text and the toasts for a lot. The three surfaces call it. None of them holds rules of its own.

**Badge data:**

- **Sale › Lots tab:** none needed. It already has the `Sale`, with `featuredLotIds`.
- **Lot page:** the lot detail bundle already carries its sale. The page reads `featuredLotIds` from it, or adds it to the bundle's sale summary if it is not there.
- **Lots list:** the admin lots list row gains three values from the existing list query, with no new read:
  - `featuredRank: number | null`: `array_position(sale.featured_lot_ids, lot.id)`;
  - `saleFeaturedCount: number`: `cardinality(sale.featured_lot_ids)`, for the disabled-at-cap state and the optimistic "#n";
  - `saleStatus`: for hiding the action and badge on ended or cancelled sales.

  The row already carries its sale's id and title. All three values are added to the API row schema, `LotsStaffRow` and the target the hook reads.

### Files

- `packages/domain/src/sale-home.ts`: `featuredLotsChange`.
- `packages/persistence/src/interfaces/sale-cover.repository.ts` and `repositories/drizzle-sale-cover.repository.ts`: `setFeaturedLots`. Also `apps/api/src/testing/in-memory-sale-cover.repository.ts`.
- `apps/api/src/services/sale-cover/sale-cover.service.ts`: `featureLot`, `unfeatureLot`, `updateHome` through `featuredLotsChange`, and the message constant.
- `apps/api/src/routes/admin/sale-cover.routes.ts`, `packages/validators` (params, `expectedFeaturedLotIds`).
- The admin lots list route and query (`apps/api/src/routes/admin/lots.routes.ts` and its repository): `featuredRank`.
- `packages/types/src/sale-cover.ts`: `FEATURED_LOTS_FULL`.
- `apps/web/src/lib/actions/admin-sale-cover.ts`, the write container client for sale cover.
- `components/admin/lots/use-feature-on-home.tsx`, `components/admin/lots/lots-staff-list.tsx`, `lib/admin/lots/lots-staff-list.vm.ts`, `components/admin/sale-detail/sale-lots-tab-board.tsx`, `components/admin/lot-detail/lot-detail-shell.tsx`.
- `components/admin/sale-cover/featured-lots-editor.tsx` (shared full message), `use-cover-draft.ts` and `cover-draft.ts` (send `expectedFeaturedLotIds`, the 409 Notice and reload).

### Tests

- Domain, `featuredLotsChange`:
  - `add`: appends; no-op when already featured; refuses at 12; refuses a lot outside the sale; keeps stale entries and counts them toward the cap.
  - `remove`: removes, and is a no-op when absent.
  - `replace`: the same cases as today's `featuredLotsRefusal` tests.
- Service, with the in-memory repository: a compare-and-set miss retries once, then returns 409. A `replace` with a stale `expected` returns 409.
- Repository integration (CI database): a concurrent `add` and `replace` leave exactly one writer's result, and the check constraint still holds.
- Routes:
  - permission: a read-only role gets 403 on PUT and DELETE;
  - status codes for each refusal;
  - the cap message equals `FEATURED_LOTS_FULL`.
- Web:
  - the hook shows no item without `SALES_ACCESS` or without a sale;
  - it disables the item with the reason at 12;
  - the toast and Undo copy;
  - the optimistic badge reverts on each refusal;
  - the lots list and sale Lots tab render the badge on desktop and as a line segment when stacked.
- Cover tab: a 409 shows the Notice, and "Reload featured lots" keeps the other draft fields.
- Screenshots at 1440 and 375, light and dark:
  - the lots list with featured rows;
  - the menu with the item enabled and disabled;
  - the lot page header;
  - the toasts;
  - the Cover tab 409 Notice.

## 3. Pin order leads the lot mix

### Rule

For each lot pool, the order in which sales take their turns becomes:

1. **Pinned sales of the pool's kind, in pin order.** For "Bid now" these are pinned sales that are live (in `liveSaleIds`). For "Highlights" they are pinned sales that are scheduled (in `comingUpSaleIds`). A pinned sale of the other kind is ignored by that pool.
2. **Every other sale of that kind, in today's order.** For "Bid now" that is soonest close. For "Highlights" it is soonest start.
3. **Then the cut to 4 sales** (`HOME_SECTION_LIMITS.lotPool.sales`), after the reorder, so a pinned sale is never cut.

`pickLotPool` is unchanged. One lot per sale per turn, at most 3 per department while other departments have lots, whole rows of 4, at most 8. A pinned sale of watches still gives at most 3 watches while paintings or cars have lots to give.

The Coming up section's order (by date) and the cover's own rules do not change. Only the pools' turn order changes.

### Data

```ts
// get-home-data.lot-pool.ts
export function lotPoolSaleIds(state: {
  sections: readonly string[];
  liveSaleIds: readonly string[];
  comingUpSaleIds: readonly string[];
}, pinnedSaleIds: readonly string[]): string[];

/** Pinned ids found in `ordered`, in pin order, then the rest of `ordered` in its own order. */
export function pinnedFirst(ordered: readonly string[], pinned: readonly string[]): string[];
```

`getHomeData` (or `buildHomeComposition` once item 1 lands) passes `homePinnedSaleIds(allSales)`, which it already computes. No API or data change.

**Public copy (decision 11)**, in `POOL_COPY`, `lib/home-sections/lot-pool-section.ts`:

| Section | Today | After |
|---|---|---|
| Bid now | "From every sale open for bidding, closing soonest first" | "From the sales open for bidding" |
| Highlights from coming sales | "From the next sales, opening soonest first" | "From the sales coming up" |

**Staff copy**, in `HomeControls`, the pin hint when pinned:

- Today: "Position 2 of 3. Live sales lead, then this order."
- After: "Position 2 of 3. Live sales lead the hero, then this order. This order also comes first in Bid now and Highlights."

`docs/design/bid-home-ux.md` §6 changes from "picked round robin across the sales, soonest first" to "round robin across the sales: pinned sales first in pin order, then soonest first".

### States

| Case | Result |
|---|---|
| No pins | Exactly today's order. |
| One live sale pinned | It takes the first turn in "Bid now" even when it closes last. |
| A pinned live sale that is 6th by close time | It takes a turn and is read. The 4th by close time drops out of the pool. |
| Pinned sale has no previewable lots, or the cover and wall took them all | Its queue is empty. The turns pass to the next sale, as an empty queue does today. |
| Pinned sale is ended | Ignored by both pools. |
| All 4 turn sales are one department | The cap gives way only when no other sale in the 4 has other departments, as today. |

The preview's turns line shows "(pinned 1)" next to each pinned sale.

### Files

- `components/sections/home/get-home-data.lot-pool.ts`
- `components/sections/home/get-home-data.ts`, or `build-home-composition.ts` after item 1
- `lib/home-sections/lot-pool-section.ts`
- `components/admin/sale-cover/home-controls.tsx`
- `docs/design/bid-home-ux.md`

### Tests

- `pinnedFirst`:
  - with no pins;
  - with pins absent from the list;
  - with pins in a different order from the list;
  - with duplicates guarded.
- `lotPoolSaleIds`:
  - "Bid now" with a pinned live sale 6th by close time comes out first, inside the 4;
  - "Highlights" ignores a pinned live sale.
- `pickLotPool` over a pinned-first order with a mixed-department fixture: the department cap holds.
- The `lot-pool-section` copy snapshot.
- Screenshots at 1440 and 375, light and dark: "Bid now" with 2 live sales, one pinned, before and after.

## 4. Quiet warnings

### Checks

One pure function, `featuredLotIssues(sale, lots, featuredLotIds)`, in `lib/home-sections/featured-lot-issues.ts`. It calls the same predicates the sections use, so a warning can never disagree with the page:

| Issue | Predicate | Row line (Cover tab and preview) |
|---|---|---|
| `notInSale` | id not among the sale's lots | "No longer in this sale." |
| `withdrawn` | `lot.status === "withdrawn"` | "Withdrawn. It will not show on the home page." (every surface) |
| `closed` | `lot.status === "ended"` while the sale is live or coming up | "Closed. Only the cover and the wall can still show it." (`hangLotPhoto` admits ended lots; `isPreviewableLot` and the strip do not.) |
| `notPublished` | `!isPublicCatalogLot(lot, sale)` | "Not published yet. It will show once it is." (every surface) |
| `noPhoto` | no `images[0]`, so it fails `isPreviewableLot`, `hangLotPhoto` and the strip filter | "No photo. Add one so it can show." (every surface) |

**Sale-level lines.** They show as a quiet `Notice` (tone info) above the featured list. At most one shows, first match wins:

- **Nothing featured:** "No lots featured. The home page picks this sale's lots itself: the top lots by bid for the cover and the wall, catalogue order for Bid now and Highlights, the highest opening bid for its Coming up picture."
  - This differs on purpose from "uses catalogue order". Only the lots sections use catalogue order.
- **One lot can hang:** "Only 1 featured lot can hang. The wall uses the top lots by bid until 2 or more can."
  - Shown when exactly 1 featured lot passes `hangLotPhoto`.
- **Catalogue not public:** "The catalogue is not public yet, so none of this sale's lots show on the home page."
  - Shown while `saleCatalogueIsOut(sale)` is false and the sale is not ended.
- **Issues found:** "3 featured lots cannot show on the home page. They stay on your list; the page skips them."
  - The count is the number of rows with any issue.

### Where they show

- **Cover tab › Featured lots:**
  - the sale-level Notice above the list;
  - the row line in `text-staff-warning-fg` under the lot label, in place of the size fact.
  - The existing `notInSale` row keeps its danger style and words, because it blocks the save. Beside it, a new tertiary button, "Remove lots no longer in this sale", shows when one or more such rows exist. One press removes exactly those rows from the draft. Staff then save as usual (decision 7).
- **Preview:** the same lines under each sale, and as "cannot show" reasons for missing featured lots.
- **Lot page:** when the lot is featured and has an issue, the header badge's tooltip adds the row line.

Nothing is a banner, nothing is a toast, and nothing blocks a save except the existing `notInSale` rule.

### Public page (decision 12)

No behaviour change. Every section already filters with its own predicate before it orders, so invalid picks are skipped and the next lot takes the place. This design adds tests that pin that down: a featured withdrawn, ended, unpublished, unphotographed or foreign lot never renders, never throws, and never leaves a short row.

Nothing deletes a staff pick automatically. A stale id stays stored until a person removes it.

### States (Cover tab)

| State | What shows |
|---|---|
| All featured lots can show | No Notice and no row lines. |
| Some cannot | The Notice and the row lines. |
| Nothing featured | The info Notice. The existing empty text under the heading is replaced by it, so the same thing is not said twice. |
| Read-only staff | The same Notices and lines, without the remove button. |
| Loading | The tab's existing skeleton. |
| The lots read for the tab failed | The tab's existing error. The checks need the lots, so no warning shows rather than a wrong one. |

### Layout

- **1440:** the row line sits under the label in the 2-line row.
- **375:** the row line wraps and is not truncated. The remove button goes full width under the Notice.
- **Light and dark:** kit warning and info tokens.

### Data

- No API change. The Cover tab already has the sale's lots (`CoverLotOption`). The tab's loader adds `status` and the public-visibility fields the predicates need.
- `featuredLotIssues` takes the `Lot` fields `isPreviewableLot` and `hangLotPhoto` read, so the Cover tab passes those fields only.
- There is no `notRead` check: since PR G the home reads every featured lot of an open sale by id, so a lot cannot fall outside the read. A featured lot the read does not return is `notInSale` ("not on the public browse read (removed, not published, or closed)" in the preview). When the by-id read itself fails, the preview shows "could not be checked; Refresh" for that sale's featured lots instead.
- The home reads them through a new public filter, `GET /lots?ids=` (at most 100 UUIDs, with the public visibility rules applied, so a draft sale's, withdrawn or deleted lot is never returned to an anonymous reader).

### Files

- New: `lib/home-sections/featured-lot-issues.ts` and its test.
- Changed:
  - `components/admin/sale-cover/featured-lots-editor.tsx`;
  - `lib/admin/sale-cover/cover-view.ts` (the extra `CoverLotOption` fields);
  - `lib/admin/sales/load-sale-cover-page.ts`;
  - `lib/admin/sale-cover/cover-draft.ts` (`removeStaleFeatured`).
- Public-page tests in `lib/home-sections/lot-pool.test.ts`, `lot-strip.test.ts` and `lib/hang/hang-selection.test.ts`.

### Tests

- `featuredLotIssues`:
  - one case per issue;
  - a lot with two issues (the order of lines);
  - each sale-level line and its precedence;
  - parity with the predicates (for each fixture lot, "has no issue" equals `isPreviewableLot`).
- Cover tab:
  - the Notice and row lines render;
  - the remove button removes only stale rows and is hidden for read-only staff;
  - nothing-featured copy.
- Public:
  - for each invalid kind, the pool, strip, wall and cover skip the lot;
  - row counts stay whole.
- Screenshots at 1440 and 375, light and dark: the Cover tab with mixed issues, nothing featured, and one hangable lot.

## Edge cases every PR proves

- A sale of watches only, a sale of cars only, and a mixed pool (painting, watch, car, jewellery). The department cap holds with a pinned single-department sale.
- Two and three live sales, one pinned and two pinned.
- A sale with 12 featured lots, a 13th attempt from the lots list and from the Cover tab, and the same message in both.
- A featured lot moved to another sale. The lots list badge moves with the stored position, and the Cover tab offers the remove button.
- The Cover tab open in one window while a lot is featured from the lots list in another. The Cover save is refused with the Notice.
- A sale run on ATG. Its lots are read by display status as today. Featuring works the same. The badge shows.
- Keyboard only: the menu item, the disabled reason on focus, and Undo in the toast. Screen reader: the toast is announced (`role="status"`).

## PR plan

Small PRs, each with the screenshots and tests above and an independent review against this document.

| PR | Contents | Depends on | Parallel with |
|---|---|---|---|
| A | **Shared write path.** `featuredLotsChange`, `setFeaturedLots` compare-and-set, `featureLot` and `unfeatureLot` routes, `expectedFeaturedLotIds`, `FEATURED_LOTS_FULL`, web actions, and the Cover tab's 409 Notice. | none | B, C, D |
| B | **Pin order in the lot mix.** `pinnedFirst`, the `lotPoolSaleIds` change, the two public subtitles, the `HomeControls` hint, `bid-home-ux.md` §6. | none | A, D |
| C | **Home composition split, no visible change.** `buildHomeComposition`, `pickLotPoolTraced`, the claim map, and the parity test. | B (both touch `get-home-data.ts` and the pool order) | A, D |
| D | **Warnings in the Cover tab.** `featuredLotIssues`, the Notice and row lines, "Remove lots no longer in this sale", and the public skip tests. | none | A, B, C |
| E | **Feature from lists and the lot page.** `useFeatureOnHome`, the lots list and sale Lots tab menus and badge, the lot page item and header badge, the `featuredRank` list field. | A | F |
| F | **Preview.** `explainHomePage`, `getHomePagePreview`, the settings section, its states and the `#featured-lots` anchor. | B, C, D | E |
| G (after Q3) | **Featured lots always read.** The home reads the featured ids of the open sales with more than 100 lots, by id and in one request (`GET /lots?ids=`), alongside their first 100 lots; the `notRead` line is removed. **Built.** | C | E, F |
| H (after Q1) | **Lead among pinned live sales by pin order** in `pickLive`. **Built.** | none | any |
| I (after Q6) | **Pinned sales always read.** `GET /sales?pinned=1` (public, at most 3, pin order) and one extra server read merged into the home sales read. **Built.** | B | any |

Order: A, B and D start together. C starts once B has merged. Then E (after A) and F (after B, C and D). G and H follow if the questions go that way. No migrations: `featured_lot_ids` and `home_pin_order` exist, and the check constraint stays.

## Open questions (recommended defaults)

1. **When two live sales are pinned, which leads the hero?** Before PR H it was the pinned sale closing soonest, not pin 1. **Decided:** pin 1, so pin order means the same thing in the hero and the lot mix (PR H, built).
2. **Public subtitles.** Change "closing soonest first" and "opening soonest first" as in decision 11? **Default:** yes, always. Keep no conditional wording.
3. **Featured lots past the first 100 lots read.** The home reads 100 lots per sale, newest catalogued first, so in a large sale an older featured lot is never considered. The sale page already reads every lot when staff have featured some (`saleroom-page-data.service.ts`). **Default:** do the same kind of thing on the home page, but cheaper: read the featured ids by id, at most 12 more rows per sale (PR G). Built in PR G as one batched read by id for all the open sales that may lose a featured lot, so the preview has no `notRead` line.
4. **Featuring a lot in a draft sale from the lists.** **Default:** allowed, as in the Cover tab. It lets staff prepare before the sale is published. The badge shows.
5. **A bulk "Feature on home" for selected rows.** **Default:** not now. Order matters, and the Cover tab is the place to order. Revisit if staff ask.
6. **A pinned sale outside the 12 scheduled or live sales read.** Before PR I, pins were found only on the sales already read (`homePinnedSaleIds(allSales)`), so a pinned sale outside those 12 was not seen. **Decided:** add a read of the pinned sales (at most 3) to the home page's sales read, through a small public list filter, `pinned=1` on `GET /sales` (PR I, built). It mattered only with more than 12 scheduled or live sales.
7. **Preview freshness.** **Default:** use the same 60-second cache as the public page, with "Built at" and Refresh. Saves on the Cover tab and the new actions already clear that cache.
8. **"Featured #n" after the sale ends.** **Default:** hidden once the sale has ended or been cancelled. Staff can still see the list on the Cover tab.
