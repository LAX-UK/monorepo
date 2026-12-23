# Bid home: Coming up

Status: approved 10 Dec 2026 (CU1–CU12, Q1–Q4 as recommended).

Coming up on the Bid home page lists the next sales. Today it is a divider list with a large date column, four small letterboxed thumbnails and a "+N" tile, and a large Remind me button at the far right of every row. This proposal turns each sale into the compact sale row that "Also live" already uses: the sale's cover picture, one date line, the title, how the sale is held, and a quiet Remind me inside the row.

Related: [bid-home-ux.md](bid-home-ux.md) (H1–H16, Also live), [bid-home-featuring.md](bid-home-featuring.md), [motion.md](motion.md).

## 1. Today

Shot on test.lax.bid, signed out, London time, four coming sales (13 Dec, 16 Dec, 19 Dec, 4 Jan 2027).

| 1440 light | 1440 dark |
|---|---|
| ![Coming up today, 1440 light](assets/bid-home-coming-up/today-1440-light.png) | ![Coming up today, 1440 dark](assets/bid-home-coming-up/today-1440-dark.png) |

| 375 light | 375 dark |
|---|---|
| ![Coming up today, 375 light](assets/bid-home-coming-up/today-375-light.png) | ![Coming up today, 375 dark](assets/bid-home-coming-up/today-375-dark.png) |

Hover today: only the title underlines.

![Hover today](assets/bid-home-coming-up/today-hover.png)

## 2. Audit, ranked

| # | Issue | Evidence | Why it matters |
|---|---|---|---|
| 1 | No picture of the sale; none at all below 1024px | No cover in the row; the strip is desktop only | Every other block on the page has an image; this one reads as a leftover list |
| 2 | Wasted space, inverted hierarchy | Content uses ~300px of a 1360px row; date 28px outranks title 18px; rows 644px tall at 1440 | The eye lands on dates; the empty band reads unfinished |
| 3 | Thumbnails look cheap | 45px pictures letterboxed in grey 52px tiles, then "+N" | Too small to show a lot; grey bars read as broken; "+N" repeats the lot count |
| 4 | Remind me oversized and detached | 120×44 secondary button, far right, four times; every instance named only "Remind me" | Competes with titles; breaks proximity; ambiguous for screen readers |
| 5 | Time laid out three ways | Date + "Opens in…" line; date only; year after the time ("Mon · 05:00 GMT · 2027") | The 7-day rule is right, but an extra line changes row shape; the year sits in an odd place |
| 6 | Date block is an exception to the one date style | "13 Dec / Sun · 10:00 GMT" vs `formatWhen` "Sun 13 Dec, 10:00 GMT" | Same fact, different shape from the cover, lot cards and calendar |
| 7 | Two sale lists, two looks | Also live is a bordered card with a 4:5 cover | Sibling sections should share one anatomy |
| 8 | Little hover feedback | Only the title underlines | The whole row is a link; nothing shows it |
| 9 | Weight mismatch | Countdown semibold 13px under a regular 14px meta line | A secondary fact is louder than the line above |
| 10 | Remind me icon differs by state | Signed out shows the ringing bell; signed in, off, the plain bell | A visitor sees the "on" icon on an "off" control |
| 11 | Departments | All test sales are art | The row must hold a watch, a car or a coin as well as a painting |

## 3. Rules kept

- Lots first (8 Dec, HL5): sale lists stay compact.
- Also live row anatomy (8 Dec): 4:5 cover at 76 / 96 / 120px, title, meta, time line, actions; two per line from 768px.
- Countdown (2 Nov, CD5): a date beyond 7 days; days and hours within a week; seconds in the final hour.
- One date style: `formatWhen`, year only when not this year.
- Time zones (10 Nov): London time on cards and lists, no chip.
- Lot pictures: one frame, whole on the mat, 4:5.
- Card link (H1–H4): one link per card; other controls raised above it.
- Image placeholder (8 Dec): hatch; label only on frames 120px or wider.
- Remind me is the sale page's follow toggle, "Remind me" / "Following".
- Motion (15 Nov): CSS only, tokens only, Lenis untouched.
- Colour: navy only on the Bid lockup; Montserrat titles, Outfit interface text.

### What this reopens

| Approved | When | Change | Decision |
|---|---|---|---|
| Calendar rows with a large date column (#1970) | 8 Dec (HL5) | Compact sale rows, two per line | CU1, CU2, CU5 |
| Lot strip on Coming up, desktop only | 24 Nov (H6), kept 8 Dec | Strip removed; the sale picture replaces it. While sales are live, coming sales' lots no longer appear on the home page | CU7 |
| Staff home preview lists the Coming up strip | 9 Dec (featuring) | Preview names the row's picture source | CU7 |
| Also live cover shown whole on the mat | 8 Dec | Covers fill the frame at the focal point, both sections | CU4 |
| Also live without a cover is text alone; its rows hold no lots | 8 Dec | Lead lot (taken after the lots section, so each lot still appears once), then hatch, both sections | CU3 |

## 4. Directions

### A. Sale rows (recommended)

The Also live row with a date line where Also live has its Live badge. Rows at 1440: 368px (today 644px). At 375: 708px (today 692px, with no pictures).

| 1440 light | 1440 dark |
|---|---|
| ![A, 1440 light](assets/bid-home-coming-up/m-A-1440-light.png) | ![A, 1440 dark](assets/bid-home-coming-up/m-A-1440-dark.png) |

| 375 light | 375 dark |
|---|---|
| ![A, 375 light](assets/bid-home-coming-up/m-A-375-light.png) | ![A, 375 dark](assets/bid-home-coming-up/m-A-375-dark.png) |

### B. Next sale featured, the rest as rows

A wide card for the soonest sale (3:2 cover, large title, four lots, View sale, Remind me), then rows three per line. Rows at 1440: 669px; at 375: 1,085px. In the upcoming state the cover hero already shows this sale (`comingUpSaleIds[0]`), so it would appear twice in a row; and it brings back the tall sale card that lots-first removed.

| 1440 light | 375 light |
|---|---|
| ![B, 1440 light](assets/bid-home-coming-up/m-B-1440-light.png) | ![B, 375 light](assets/bid-home-coming-up/m-B-375-light.png) |

Dark: [1440](assets/bid-home-coming-up/m-B-1440-dark.png), [375](assets/bid-home-coming-up/m-B-375-dark.png).

### C. Editorial cover cards

Four portrait cover cards; a sideways scroller on phones. 557px at 1440; 536px at 375 with one sale in view. The pictures outweigh the lot sections above, a phone hides three sales, and one or two sales leave the row mostly empty.

| 1440 light | 375 light |
|---|---|
| ![C, 1440 light](assets/bid-home-coming-up/m-C-1440-light.png) | ![C, 375 light](assets/bid-home-coming-up/m-C-375-light.png) |

Dark: [1440](assets/bid-home-coming-up/m-C-1440-dark.png), [375](assets/bid-home-coming-up/m-C-375-dark.png).

### Comparison

| | A | B | C |
|---|---|---|---|
| Rows, 4 sales, 1440 | 368px | 669px | 557px |
| Rows, 4 sales, 375 | 708px | 1,085px | 536px, one in view |
| Fits lots first | Yes | Partly | Partly |
| Same anatomy as Also live | Yes | Rows only | No |
| Upcoming state | Fine | Next sale shown twice | Fine |
| 1–2 sales | Half-width row | Fine | Mostly empty |
| Images | 4 × 256w, lazy | 1 × 768w + 3 + 4 lots | 4 × 640w |
| Build | Small | Medium | Medium |

## 5. The recommended row

1. **Card.** 1px `--lax-line` border, `rounded-lax-card` (12px), 12px padding, surface, 16px gap. Mouse hover is `MARKETING_CARD_LIFT` (`hover-press.css`): 1px rise over `--lax-motion-lift`, a 1px ring at 20% ink, picture zoom 1.02 over `--lax-motion-media`, title underline.
2. **Picture.** 4:5, `rounded-lax-badge` (4px); 120px from 1024px, 96px from 768px, 76px below. Staff cover fills the frame at its focal point; a fallback lot is shown whole on the mat; then the hatch. `alt=""`.
3. **Date line.** Outfit 13/20 medium, ink: `formatWhen` ("Sun 13 Dec, 10:00 GMT"; "Mon 4 Jan 2027, 05:00 GMT"). Within 7 days a muted suffix "· Opens in 3 days 10 hours" (`coverTimeLeft`), ticking "Opens in 42:09" in the final hour (`CoverTimeLine`). Below 1280px (two rows to a line leave little room) the suffix takes its own line, without the dot.
4. **Title.** Montserrat 18/28 medium (16/24 below 768px), two lines at most. The row's one link (`CardLink`).
5. **Meta.** Outfit 13/20, muted, unchanged words: "Online and in the room · 6 lots".
6. **Remind me.** Kit `ghost` button, size `sm` (32px), bell 16px, inside `CardLinkRaised`, pulled 10px left so the bell lines up with the text; `lax-target` raises it to 44px for touch. Today's button measures 44px in Chromium at 1440, so PR 2 confirms the desktop height; with no border it stays quiet either way. Accessible name "Remind me about {sale}".

## 6. States

| State | Behaviour |
|---|---|
| One sale | Left half, as Also live |
| Three sales | Third row on the left of the second line |
| No cover | Lead lot whole on the mat, taken only from lots the sections above left; else the hatch ("Auction cover", `PLACEHOLDER_LABELS.saleCover`, at 120px only); a failed image shows the hatch with no label |
| Long title | Two lines, then an ellipsis; full title is the link name |
| Another year | "Mon 4 Jan 2027, 05:00 GMT" |
| Reminder set | "Following", ringing bell, `aria-pressed="true"` |
| Signed out | "Remind me" leads to sign in and back to the sale |
| Final hour | Suffix ticks each second |
| Start passed before refresh | "· Opening now" |
| No lots, consignments open | Meta names the deadline; Remind me and "Consign a work" |
| Sale run on the partner platform | Date line without a suffix, even within 7 days |
| Mixed departments | Covers crop at their focal point; neutral wording |
| No coming sales | Section not drawn |

![Pictures: cover, lead lot, none](assets/bid-home-coming-up/st-3.png)
![Long title, another year](assets/bid-home-coming-up/st-4.png)
![Reminder set](assets/bid-home-coming-up/st-5.png)
![Final hour, start passed](assets/bid-home-coming-up/st-6.png)
![No lots yet](assets/bid-home-coming-up/st-7.png)
![Hover, and focus on Remind me](assets/bid-home-coming-up/st-8.png)
![Mixed departments, sample values](assets/bid-home-coming-up/st-10.png)
![Sale bidding on the partner platform](assets/bid-home-coming-up/st-10b.png)
![Cover filled at the focal point (left) and whole on the mat (right)](assets/bid-home-coming-up/st-10c.png)

| Phone, long title, final hour | Phone, reminder set, no picture, consign |
|---|---|
| ![Phone long title](assets/bid-home-coming-up/st-11.png) | ![Phone states](assets/bid-home-coming-up/st-12.png) |

## 7. Copy

| Place | Text |
|---|---|
| Heading / link | Coming up / Auction calendar (unchanged) |
| Date line | Sun 13 Dec, 10:00 GMT · Mon 4 Jan 2027, 05:00 GMT |
| Suffix | · Opens in 3 days 10 hours · Opens in 42:09 · Opening now |
| Meta | Online and in the room · 6 lots (unchanged rules) |
| No lots | Online · consignments close 9 Jan 2027; link "Consign a work" |
| Remind me | Remind me / Following; names "Remind me about {sale}" / "Following {sale}" |
| Hatch label | Auction cover (120px frames only) |

## 8. Accessibility, speed, motion

- One link per row (`CardLink`); Remind me and Consign a work are raised siblings, never nested; the focus ring surrounds the card (`CARD_LINK_CARD`); Remind me keeps its own ring.
- 44px targets on touch; `<ul>` of `<article>`, `<h3>` titles, `<time datetime>`.
- 4 pictures instead of 16, `bidCardSrcSet`, `sizes="(min-width: 1024px) 120px, (min-width: 768px) 96px, 76px"`, lazy; below the fold, never the LCP; fixed 4:5 boxes, no layout shift.
- No new client code: rows stay server components; the final-hour tick and Remind me are existing islands. ItemList data (H12) and `revalidate = 60` unchanged.
- Motion: the kit card hover only (`hover-press.css`): 1px lift over `--lax-motion-lift`, picture zoom 1.02 over `--lax-motion-media`, `--lax-ease-out`, mouse only; reduced motion drops the lift and zoom, the underline stays. No entrance reveal; Lenis untouched.
- Contrast: muted 13px text 6.6:1 on white, 7.2:1 on `#181a1a`.

## 9. Decisions

| ID | Decision | Recommended | Alternatives |
|---|---|---|---|
| CU1 | Direction | A, sale rows | B featured + rows; C cover cards |
| CU2 | Layout | Two per line from 768px, up to 4 sales | One full-width row per line |
| CU3 | Picture fallback | Cover → lead lot (taken after the lots section, each lot once) → hatch, in Coming up and Also live | Text alone (Also live today); hatch only |
| CU4 | Cover in the frame | Fill at the staff focal point; fallback lots whole on the mat; same in Also live | Whole on the mat for covers too |
| CU5 | Date | One date line in the one date style | Small date stamp left of the picture |
| CU6 | Countdown | Muted suffix on the date line within 7 days; rule unchanged | Countdown on every row; none on home |
| CU7 | Lot strip | Removed; staff preview names the picture source. Cost: while sales are live, coming sales' lots leave the home page | Keep a 4-lot strip from 1024px without "+N" |
| CU8 | Remind me | Kit ghost sm with bell, under the meta line, sale in its name | Secondary sm; icon-only bell |
| CU9 | Remind me icon | Plain bell when off, ringing bell when on, in the shared toggle | Leave as is; "Reminder on" wording |
| CU10 | Shared row | One app-level sale row for Also live and Coming up | Two components |
| CU11 | Motion | Kit card lift; no reveal | Add `MarketingReveal` |
| CU12 | Passed start | "Opening now" | Keep "Live now" |

## 10. Open questions (defaults)

- **Q1.** Remind me on a coming sale run on the partner platform: yes, the same follow, no ticking clock.
- **Q2.** Sales shown on a phone: 4.
- **Q3.** Signed-in follow state is read per row (up to 4 requests): leave; batch later.
- **Q4.** More than 4 coming sales: "Auction calendar" without a count.

## 11. Build plan

| PR | Contents | Depends on |
|---|---|---|
| 1 | Shared sale row and sale picture (cover fill at focal point, lead-lot fallback whole on the mat, hatch); Also live moves onto it (CU3, CU4, CU10) | Approval |
| 2 | Coming up on the shared row: `when`, suffix, picture and source from `buildComingUp`; strip and date block removed; two per line from 768px; ghost Remind me with the sale in its name; shared toggle icon fix; `/dev/coming-up` fixture and spec (CU2, CU5–CU9, CU11, CU12) | PR 1 |
| 3 | Bid admin home preview: Coming up line names each row's picture source; featuring doc updated (CU7). **Done** (with the preview in PR #2298) | PR 2 |

Each PR: screenshots at 1440, 768, 375 and 320, light and dark, every state above; keyboard and screen reader walk; home JS budget unchanged; independent review against this document.

Not in this work: section order, which sales appear, the cover hero, the lot sections, the Auction calendar page.
