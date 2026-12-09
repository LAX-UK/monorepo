# LAX Bid homepage: whole-card clicks, more lot images, every sale state

Status: approved 24 Nov 2026 (H1–H16, F1–F5; Q1–Q5 on the recommended answers).

This spec covers the Bid homepage across all twelve departments, from paintings to watches and motor cars, and the card behaviour shared by Bid, Shop and lax.art. It was written against `main` on 24 Nov 2026.

## Rules that do not change

These come from earlier owner decisions and every PR keeps them:

- **One frame for every lot picture** (16 Nov): the whole picture, on the same mat, in a 4:5 box, never cropped. Source: `packages/marketing-ui/src/lot-media/lot-card-media-frame.ts`.
- **Lot card decisions of 16 Nov:** clean image, heart by the lot number, quick look on desktop hover only.
- **Untouched:** the cover hero, header, footer and Lenis.
- **Motion:** CSS only, through the existing tokens.
- **Colour:** one LAX identity. Navy is Bid-only, each product keeps its own accent, and the fonts are Montserrat and Outfit only.
- **Section order:** as in `HOME_SECTION_ORDER` (`packages/domain/src/home-state.ts`). A section with too little content is removed, never shown empty. Each lot appears once on the page (`get-home-data.lot-pool.ts`).
- **Never shown:** sales that are not announced, private sales, unpublished lots and unpublished results. Use the same filters as the Results page and alerts.

## 1. Today (main, 24 Nov)

| Section | Today | What can be clicked | Plan |
|---|---|---|---|
| Cover | Up to 3 slides. Slide 1 loads eagerly with `fetchpriority=high` | Buttons and the lot credit | Keep |
| Live now / hang | 2 or more live sales: a row of live sale cards (see "Live now" below); one live sale: the hang (up to 12 works) | Each work, or each card | LN1–LN9 |
| Coming up (`home-sale-card.tsx`) | 1 sale is a feature card, 2–3 sales a row. Each has a 3:2 cover, date, title, meta, the action (Preview, View sale or Consign a work) and Remind me | Title text and the action only | H1, H2, H6 |
| Lot rails | `HomeLotGrid` / `MarketingWorkCard`, 4–8 lots in the one frame | Picture (a hidden duplicate link) and title | H3 |
| Recent results | One sale result row: the latest (see below) | Whole row, and each top-lot tile | Rows replace the figures strip and lot cards |
| Departments | Up to 12 tiles. The staff image first, then the latest sold lot. Departments with open lots come first | Picture (hidden duplicate) and name | H3, H8 |
| Artists | Up to 4, portrait first | Picture and name | H3, H9 |
| Selling, Alerts, Press | As approved | Buttons and headline | Keep; press gets H3 |
| Search data | WebPage, breadcrumb, and an ItemList of up to 4 upcoming sales | — | H12, H13 |

## 2. Cards: a click anywhere on a card opens it

**The pattern.** The card's title link is stretched over the card with an invisible `::after` layer (`position:absolute; inset:0`), and the card is `position: relative`.

- There is one real link per card, so cmd-click, middle-click and "Copy link" work anywhere on it.
- Keyboards stop on it once, and screen readers name it by its title.
- Controls with their own job sit above the layer (`position: relative; z-index` above it).
- This replaces the hidden duplicate picture link (`tabIndex={-1}` with `aria-hidden`).

Evidence: Heydon Pickering (Inclusive Components, "Cards") and Adrian Roselli ("Block links, cards, clickable regions").

**Decisions:**

- **H1 — Coming up.** Stretch the existing title link in `home-sale-card.tsx`.
  - The cover keeps `alt=""`.
  - The card is clickable with or without a cover.
- **H2 — the action button.**
  - When the action's href equals the sale href ("Preview", "View sale"), draw it as the same primary button. Make it part of the card link and hide it from assistive technology (no second link).
  - When the action goes elsewhere ("Consign a work"), it stays a real link above the layer.
  - Remind me (`home-sale-remind.tsx`) always stays its own control above the layer.
- **H3 — one shared primitive.** It lives in `@auction/marketing-ui` (working name `CardLink`). It is used by:
  - Coming up;
  - `MarketingWorkCard` and the Bid lot card (`apps/web/src/components/lot-card/lot-card.tsx`), so every lot card on Bid changes: sale page, search, results, watching and home;
  - department tiles, artist cards and press cards.

  Remove the hidden duplicate picture links. The heart, quick look and `LotCardBidderState` controls sit above the layer.
- **H4 — hover, focus and touch.** No new motion.
  - Hover uses `MARKETING_CARD_LIFT` and `MARKETING_CARD_MEDIA_HOVER`, only on devices that can hover.
  - Keyboard focus draws `FOCUS_RING` around the whole card using `:has(:focus-visible)`.
  - Controls above the layer are at least 44×44px, with 8px clear space around them.
- **H5 — accepted trade-off.** Card text cannot be selected by dragging. Lot pages keep their text selectable.

### Recent results rows

The most recent sale that ended within the last 90 days (`recentResultsDays`), with final results
and at least one lot sold. One row keeps the home page light; every other sale is on Results
through "All results". A sale with pending results or nothing sold is left out; if none
qualify the section is hidden. Between seasons the window is the full twelve months and the
subtitle is "The last twelve months at LAX Bid"; otherwise the subtitle is "Prices include buyer's
premium". Heading "Recent results", link "All results".

Each row is `ResultsSaleRow` (the Results page row) with its optional `row.strip`: sale title, the
ended line and the Sold and Total figures on the left; the sale's top lots (max 4, from
`resultsSummary.topLots`) as small square tiles on the one mat in the middle, picture whole, then
the label under the picture, then the price (14px semibold, tabular, one line); a secondary "See
results" cue on the right. The label is "Top lot" only on the lot the summary names as the sale's
top lot (matched by id, not list position); every other tile reads "Lot N" (or the shortened title
when a lot has no number). ATG sales have no prices and no ranking, so every tile shows its lot
number. The whole row opens the sale's results (`CardLink`); each tile, label and price included,
is one link to its lot and its own tab stop, with the lot title on hover ("Lot 4, Estuary,
Evening, sold for £8,750"). Hover lifts the row and underlines its title; focus draws a 2px ring
round the row. Ended lots offer no Quick look or heart.

- Fewer than 4 sold lots: only the tiles that exist. No photographs: no strip, a text row.
- If the sale's true top lot has no photograph, no tile says "Top lot".
- A sale run on ATG: Sold but no Total; tiles show pictures without prices, and one note "Sold at
  LAX Auctions" sits under the strip (not on each tile).
- Desktop (1280px and up, `xl`): one horizontal row; the strip is four tiles about 132px wide with
  a 16px gap (about 576px). Below 1280px the row stacks, and from 768px the strip keeps its desktop size (tiles about 132px, 16px gap) instead of stretching: the title and figures need about 360px
  beside the strip and cue, which only fits from about 1240px.
- Phone: title, figures, a 4-column tile strip with 8px gaps, then a "See results" line with a top
  border and chevron. A seven-figure price steps down to 12px in a narrow tile and truncates as a
  last resort; the full price stays in the link's accessible name. No sideways scrolling.
- Between seasons a sold lot may appear both in Notable results and in a Recent results tile.
  Accepted.
- The Results page row is unchanged: it sets no `strip`.

### Live now (approved 7 Dec 2026, option A, LN1–LN9)

With two or more live sales, "Live now" is a row of live sale cards. It replaces the tabs, which never fitted the page: they hid every sale but one behind a click. One live sale keeps today's "In this sale" hang, unchanged.

- **LN1 — cards, not tabs.** Two or more live sales are a row of cards, every sale visible at once. The tabs are gone from the home; the kit `Tabs` stays in the kit.
- **LN2 — one card.** It is the Coming up card (`HomeSaleCard`) in a live state, not a new component. Card spacing, radius and title size follow the Coming up card.
- **LN3 — what a live card shows,** in this order:
  - the cover with the neutral Live badge;
  - the close line, drawn by the shared rule (`saleCloseLine`, `useSaleCloseLine`, `SaleCloseLine`; PR #1939) and never reworded;
  - the title, two lines at most;
  - how the sale is held, in the words Coming up uses ("Online", "Online and in the room", "In the room, London") · lot count;
  - the open-lot strip (`LotPreviewStrip`, square mat, picture whole). Each tile is its own link and tab stop, named "Lot N, title", and at least 44px;
  - the primary "View lots" (part of the card link) and a second action by viewer and sale (LN9).
  - No bid totals, Quick look or heart.
- **LN4 — order and cap.** Soonest close first, at most 3 cards. With 4 or more live sales the section link reads "All live sales (n)" and goes to `/sales?tab=live`; with 3 or fewer there is no link.
- **LN5 —** the sale on the cover gets its card like any other, not marked differently.
- **LN6 — close line.** Never "Closes now": "Lots closing now", "In the room now" (from the `inRoomNow` flag), seconds in the final hour, and a date beyond 7 days. All of it comes from the shared rule.
- **LN7 — thin sales.** A live sale with few or no photos still gets a card. The strip is the Coming up strip's own rule: it needs 4 photographed lots and is hidden under that, and the "+N" tile counts the lots past the four shown. Lots the cover or the rail placed are left out of it. With no cover the card stands on the plain surface, as Coming up does.
- **LN8 — layout.** Two cards are 2 columns on the Coming up row's grid and spacing. Three cards are 3 columns from 1024px; between 768px and 1024px they are 2, so each strip tile stays at least 44px. Under 768px the cards stack in a compact form with no cover picture (the strip carries the pictures; the Live badge moves into the card body); nothing scrolls sideways.
- **LN9 — second action.** One decision table (`liveCardAction`), first match wins:

  | Viewer and sale | Second action |
  |---|---|
  | Staff | none |
  | Sale run on ATG | "Bid on LAX Auctions" link |
  | In-room-only sale | none |
  | Registration declined | none |
  | Registration pending | "Registration pending", a quiet line with a dot |
  | Registration approved | "You’re registered", a quiet line with a dot |
  | Anyone else | "Register to bid" text link to the sale page's register section |

  The registration is read in the browser after the page renders (`useCoverViewer`), so the cached page is the same for everyone; until it is known the visitor's action shows.
- **Hover, focus, colour.** The kit card lift and title underline; the whole card opens the sale (`CardLink`); the buttons and strip tiles are their own tab stops, with focus rings that are never clipped. Tokens only, no new colours.
- **Budget.** The cards are server components. Only the ticking close line and the second action are client code, and both already existed. The tabs' client code is gone.

## 3. Images

- **H6 — lot preview strip** on Coming up cards. Built as a shared component in `@auction/marketing-ui`.
  - **When it shows:** the catalogue is published, and at least 4 public lots with a photo remain after the cover, hang and rails have taken theirs (each lot still appears once). Otherwise there is no strip, and never placeholders.
  - **Which lots:** featured first, then highest low estimate, with at most 2 per department while others are available.
  - **Layout:** a row card shows 4 thumbnails, plus a "+N" tile when the sale has more lots (N = lot count − 4). A feature card shows 5 from 768px.
  - **Thumbnails:** 1:1 boxes on the mat, picture whole (the one-frame look at thumbnail size), 6px gap, under the meta line.
  - **Images:** `alt=""` (they are part of the card link), lazy loaded, with `sizes="(min-width:1024px) 7vw, (min-width:640px) 12vw, 22vw"`.
- **H7 — Notable results** (between seasons only, right after the cover). Built as a shared component.
  - **Data:** sold lots with published results from the last 365 days (`resultsBandDays`), by hammer price, at most 2 per department, 8 lots.
  - **When it shows:** only with 4 or more lots. 4–7 lots show one row of 4; 8 lots show two rows.
  - **Cards:** standard lot cards.
  - **Copy:** heading "Notable results", subtitle "The highest prices at LAX Bid in the last 12 months", action "All results" to the Results page.
- **H8 — Departments in the upcoming state,** after Coming up. The tile rules are unchanged.
- **H9 — Artists show work first.** Use a lot image by the artist first (an upcoming lot, else the most recent sold lot), and the portrait only as a fallback.
- **H10 — Between seasons, in order:** cover (as today), Notable results, Recent results, Selling, Departments, Artists, Press.

## 3b. One LAX family

`MarketingWorkCard` is used by Bid lot cards, Shop edition cards (`apps/shop/src/components/catalogue/shop-edition-card.tsx`) and lax.art artwork cards (`apps/art/src/components/catalogue/art-artwork-card.tsx`). lax.art's Art Hub spotlight (`apps/art/src/components/art-hub/art-hub-spotlight.tsx`) already stretches its title link with one-off code.

- **F1 — one card behaviour across the family.** `CardLink` lives in `@auction/marketing-ui`.
  - `MarketingWorkCard` uses it, so all three products change together.
  - The Art Hub spotlight switches to the shared primitive.
  - Hover, focus, motion and tap targets are the same everywhere.
- **F2 — what differs between products:** only the accent and the content. Navy stays Bid-only, and each product keeps its own accent through the existing tokens.
- **F3 — build once.** The strip, Notable results and the For you row are shared components. Bid uses them first. Data stays per product.
- **F4 — same words for the same action:** "Remind me", "Change interests", "All results", "View all".
- **F5 — proof.** The card PR includes screenshots of Bid, Shop and lax.art cards at 1440 and 375px, in light and dark. Every consuming app's Tailwind `@source` includes marketing-ui (the lesson from #635).

## 4. Signed-in buyers

- **H11 — "For you" row** (built last).
  - **Who:** signed-in buyers with saved category interests (`user_category_interests`).
  - **Where:** one row right after the live or hang section.
  - **Content:**
    - heading "From <department>";
    - subtitle "Because you chose <department>";
    - action "Change interests", linking to where interests are edited in their account;
    - 4 upcoming or live lots, from their first interest that has 4 or more, as standard lot cards.
  - **Otherwise:** nothing shows.
  - **Loading:** separately from the cached page (client fetch or a streamed boundary), so the public page stays cached with `revalidate = 60`.

  Evidence: Nielsen Norman Group on personalisation and recommendations.

## 5. Search and speed

- **H12 — search data.**
  - Keep the homepage ItemList. It gets no special result in Google, so it is not a goal.
  - Check a real sale page in Google's Rich Results Test, and record the result in the PR. Do not promise Event results for online-only sales until that check passes.
- **H13 — image sitemap.** Add each lot's main picture to its sitemap entry, using `image:loc` only (Google has retired the other image tags). Published lots only. Pictures are real `<img>` elements, never CSS backgrounds.
- **H14 — speed budget in CI.**
  - Run Lighthouse CI on the homepage in all 5 states (seeded or fixture data), on a mobile profile and on desktop.
  - The run fails above: LCP 2.0s, CLS 0.05, TBT 200ms.
  - Only cover slide 1 loads eagerly. Every new tile has a fixed-ratio box, explicit `sizes`, and lazy loading.
- **H15 — image descriptions.**
  - Images inside a card link: `alt=""`.
  - Lot images shown on their own: the staff-written description from the lot's `marketingDetails`. Otherwise one shared helper builds "Lot 12, <artist>, <title>", or "Lot 9, <title>" when there is no artist.
- **H16 — rendering.** The page stays server-rendered with `revalidate = 60`. The new sections add no client JavaScript and no new libraries (except H11).

## 6. Section order after the change

| State | Order after the cover and live/hang |
|---|---|
| live | bidNow · forYou · comingUp (+strip) · recentResults · departments · selling · alerts |
| justEnded | highlights · forYou · comingUp (+strip) · departments · artists · selling · alerts |
| upcoming | highlights · forYou · comingUp (+strip) · **departments** · recentResults · selling · alerts |
| recentResults | forYou · topLotsOfSale · selling · departments · artists · alerts |
| betweenSeasons | forYou · **notableResults** · recentResults · selling · departments · artists · fromLaxAndPress |

The order is `HOME_SECTION_ORDER` in `@auction/domain`. The lots section (bidNow or highlights) is
drawn from several sales and names each lot's sale when the lots come from more than one. While a
sale is only coming up the page draws no hang: the lots section and the Coming up strips show its
lots. A section with nothing to show is removed, never emptied.

The lots pool is picked round robin across the sales, soonest first, with at most 3 lots per
department while other departments still have lots. It is cut to whole rows of 4 up to 8 lots
(dropped when fewer than 4 remain) and draws from at most 4 sales. A lot of an in-room-only sale
(a delivery mode that takes no web bid) has no Bid button and no clock. Its card says "In the room
now" while the sale's `inRoomNow` flag is set (room session live or paused), otherwise "In the room
· Sat 12 Dec", the day worded as the lot page words it. A hybrid sale's lots keep their Bid button
and clock. Ended lots and lots run on ATG get no room line. Known gap: the For you row reads lots
without their sale, so it says "In the room" and never "In the room now".

## 7. Edge cases each PR proves with screenshots

- 1, 2 and 3 upcoming sales;
- a sale with no cover;
- a sale before its catalogue is out ("Consign a work");
- fewer than 4 lots with photos (no strip);
- a sale of only cars;
- a mixed row (portrait painting, watch, car, handbag);
- a 60-character title at 320px;
- two live sales;
- no results in 12 months;
- a signed-in buyer with no interests;
- reduced motion, dark mode, and keyboard only.

## 8. Build

| PR | Contents | Depends on |
|---|---|---|
| 1 | `CardLink` + Coming up (H1, H2, H4, H5) | — |
| 2 | Card link across the family (H3, F1, F5) | PR 1 |
| 3 | Speed budget in CI (H14) | — |
| 4 | Lot preview strip (H6, H15) | PR 1 |
| 5 | Departments in upcoming, artists work-first, Notable results, quiet season (H7–H10) | — |
| 6 | Image sitemap + Rich Results check (H12, H13) | — |
| 7 | For you row (H11) | — |
| Q1 | Jewellery and Handbags & accessories as Bid departments 13 and 14 (`product` style) | — |

There are no migrations, unless Q1 needs a category row. In that case use a seed or idempotent data step and follow the migration rules.

**Every PR provides:**

- screenshots at 1440, 768, 375 and 320px, in light and dark, for every state it touches;
- a keyboard and screen reader walk;
- no visible change outside its scope;
- an independent review against this spec.

## 9. Answers (recommended defaults, approved)

- **Q1:** add Jewellery and Handbags & accessories as Bid departments (product style).
- **Q2:** the editorial band comes later, through the cover slide editor.
- **Q3:** a maker or brand field is its own design later. The homepage shows artists only until then.
- **Q4:** build the For you row, last.
- **Q5:** no new tracking tool. Judge the changes with Search Console, the speed checks and sale-page visits arriving from the homepage.
