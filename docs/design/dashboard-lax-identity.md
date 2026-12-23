# Dashboards with a little more LAX (design proposal)

Status: proposal for approval. Nothing here is built yet.

Scope: the four dashboards people land on.

| Dashboard | Where | Accent |
| --- | --- | --- |
| Bid admin Overview | `apps/web/src/app/admin/(platform)/(dashboard)/page.tsx` (`PersonalDashboard`) | Bid navy, identity only |
| LAX Admin Overview | `apps/shop-admin/src/app/(staff)/overview/page.tsx` | none (ink) |
| LAX Account Home | `apps/account/src/app/account/page.tsx` (`AccountOverviewHeader`, `CollectionCard`) | teal, on the logo, primary button, focus ring and active nav only |
| Bid client workspace Home | `apps/web/src/app/(client)/home/page.tsx` (`OrganisationHome`) | Bid navy |

The Bid client Home exists for organisations only. A personal account starts at My bids, which is not part of this proposal.

## In short

The new layouts are clear, and they stay as they are. What they lack is the LAX voice that the public sites already have: the LAX mark, Montserrat used for display figures, the hatch, and ink on paper. This proposal adds six small moves that carry those cues into the dashboards, with no new colours and no new components beyond what the kits already hold:

1. **DI1** The LAX mark replaces the "B" and "L" tiles in the staff shell.
2. **DI2** One masthead line, today's date, above every dashboard title. LAX Admin also gets the same greeting as Bid admin.
3. **DI3** Headline figures in Montserrat, the face LAX already uses for countdowns and hammer prices.
4. **DI4** One hatched face in each empty-state drawing, so empty panels carry the hatch the products use for a missing picture.
5. **DI5** Sparklines drawn in ink. The good or bad news moves to the change chip, which already says it in words.
6. **DI6** LAX Account's summary counts read label-then-figure, like the kit metric cell everywhere else.

Every move is a kit change first, so all four dashboards get it the same way. Only the accent and the content differ.

## What stays exactly as it is

- The layouts, the order of sections, the work inbox, Needs you and every action.
- The colour rule: navy only inside Bid's interface, teal only on Account's four approved places and never for success, ink for LAX Admin. No accent is added anywhere.
- Buttons, cards, badges, tables, radius, spacing and the 4px grid.
- Motion: no new animation. Lenis is untouched, and the approved motion tokens are unchanged.
- The hatched image placeholder itself. DI4 reuses its pattern inside the drawings and does not change the placeholder.

## Current state

The screenshots below were taken on the test environment on 9 December 2026 with seeded staff and client accounts. Names and data are seed data.

### Bid admin Overview

![Bid admin Overview today, light](assets/dashboard-lax-identity/bidadmin-1440-light-before.png)

What works:
- The page leads with the work inbox.
- The metric strip is calm and tabular.
- The active nav item carries a thin navy bar, which is the right amount of Bid.

Where it feels generic:
- The shell's identity is a 24px navy square with a "B". It could belong to any SaaS tool, and nothing in it says LAX.
- The figures (3, 22, 25) are Outfit at 20px, the same voice as the table text.
- The sparklines are green, red or grey by tone. A green line with no change chip ("Live lots") is colour with no words.
- The empty panels ("No sales coming up") use the shared drawing set, but the drawing is a bare outline.

### LAX Admin Overview

![LAX Admin Overview today, light](assets/dashboard-lax-identity/laxadmin-1440-light-before.png)

What works:
- One clear Needs attention list, with nothing else competing.

Where it feels generic:
- An "L" tile and the word "Overview" make the most anonymous header of the four. Bid admin greets the person, but LAX Admin does not.
- It has no metrics, charts or empty states, so only the shell and the header moves can reach it. DI1 and DI2 are what give it a visible change.

### LAX Account Home

![LAX Account Home today, light](assets/dashboard-lax-identity/account-1440-light-before.png)

What works:
- This is already the most LAX of the four: the Account lockup, a Montserrat greeting, Montserrat figures, product names in their own accents and the product lockups in "Your LAX products".

Where it differs:
- Its summary counts put the figure above the label ("26 / Works owned"). The kit metric cell used by the other dashboards puts the label first.
- The title stands alone, with nothing marking the day. Small, but it is the one dashboard that already looks editorial, so it sets the pattern for the others.

### Bid client workspace Home

![Bid client Home today, light](assets/dashboard-lax-identity/bidclient-1440-light-before.png)

What works:
- The Bid lockup in the sidebar and the family bar.
- Upcoming sales on the paper mat with the artwork, which is the strongest identity moment on any dashboard.

Where it feels generic:
- The At a glance figures (£11,000.00, 7 lots) are Outfit, while LAX Account sets the same kind of figure in Montserrat. These are two client dashboards of one family with two figure voices.

### Phones and dark mode

![Four dashboards at 375px today, light](assets/dashboard-lax-identity/phones-375-light-before.png)

The staff phone bar shows only the tile. Dark mode is sound on all four, and every move below is checked in both schemes.

## The identity moves

Each move names the element, the file, before and after, the products it reaches, the risk, a recommendation and the alternatives. Exact copy is in quotes.

### DI1. The LAX mark in the staff shell

- **Element:**
  - `ProductMark` and the product name inside `ProductSwitcher` (`packages/staff-ui/src/shell/product-switcher.tsx`);
  - the phone top bar's mark (`packages/staff-ui/src/shell/staff-shell.tsx`);
  - the tiles in the switcher menu rows.
- **Before:** a 24px tile filled with the accent (navy "B" for Bid admin, ink "L" for LAX Admin), then "Bid admin" or "LAX Admin" in Montserrat 14 semibold.
- **After:** the plain LAX mark, the same outline as every LAX lockup (ink strokes, the mist slash), with a 1px by 16px hairline and the product name after it.
  - Sidebar: mark 18px tall.
  - Collapsed rail: the mark alone, 14px tall (29px wide, fits the 56px rail).
  - Phone bar: mark 15px tall, then the name at 13px. The search pill takes the remaining width.
  - Names:
    - Bid admin reads "LAX | Bid admin", with "Bid" in the Bid accent (navy, `#a5b7e9` on dark). This is the existing rule that a product's name takes its product's colour.
    - LAX Admin reads "LAX | Admin", because the mark already says LAX.
  - The accessible names stay "Bid admin" and "LAX Admin".
  - Switcher menu rows: the tile goes, and the name is set the same way.
  - In the collapsed rail the mark sits centred in the 56px column. The mockup below shows it before centring.

![Collapsed rail: today and with the mark, light and dark (2x)](assets/dashboard-lax-identity/collapsed-rail.png)

- **Correction after review:** Bid admin wears Bid's own mark (the A holds the auction gavel, `@auction/branding/bid-mark`), alone, with no ".BID" and no tagline, at the same sizes; LAX Admin keeps the plain mark.
- **Products:** Bid admin and LAX Admin.
- **Risk:** low to medium. It touches the header of every staff page.
  - `staff-ui` gains a dependency on `@auction/branding`, but only on `lockup/lax-mark.ts`, which exists for pages that draw only the mark and ships no lockup table.
  - On a phone the search pill narrows from about 190px to about 110px. It still opens the command palette, and its placeholder truncates as it does today.
  - In staff, the Bid accent now appears on the word "Bid" and the active-nav bar instead of on the tile. The `theme.css` comment that says "tile and active-nav bar" is updated with it.
- **Recommendation: A** as described.
- **Alternatives:**
  - B: keep the tile, and show the mark only on the sign-in and loading screens.
  - C: use the compact Bid lockup (LAX .BID). Rejected: at 18px the ".BID" descriptor is about 4px tall and unreadable, and LAX Admin has no compact lockup.
  - No new "LAX Admin" lockup is invented in any option.

### DI2. One masthead line on every dashboard

- **Element:** the header of the four dashboard pages only, not every page.
- **Before:**
  - Bid admin: "Good day, {first name}" (or "Overview" when the greeting widget is off).
  - LAX Admin: "Overview".
  - Account: "Welcome, Charlotte".
  - Bid client: "Home".
- **After:** one line above the title: today's date, "Wednesday 9 December".
  - Type: Outfit 12/16 in staff and 13/16 on client pages, weight 500, muted colour, letter-spacing 0.02em, sentence case. It is the same quiet label the lax.art hero uses ("Exhibition").
  - The date is the London calendar day, formatted by `@auction/datetime`. London is the business day that deadlines already follow. It also needs no time-zone cookie: LAX Account and LAX Admin do not read `lax_tz` today. The date is drawn on the server, with no time of day, so it never ticks and cannot mismatch on hydration.
  - LAX Admin's title becomes "Good day, {first name}" ("Good day, Ruth" in the mockup), with the same greeting and the same fallback ("Overview" with no name) as Bid admin, so the two staff tools match.
  - Account keeps "Welcome, Charlotte" and Bid client keeps "Home": both are approved titles.
- **One pattern:** a small kit piece, `DashboardEyebrow` in `@auction/ui/lax`. It reads the density layer for its size, and every dashboard header renders it above its `h1`.
- **Products:** all four dashboards.
- **Risk:** low.
  - The long date ("Wednesday 9 December") is a second date style beside the approved one-date-style rule ("Thu 12 Nov, 04:49 GMT" everywhere). It would be its own named format in `@auction/datetime`, used only for this masthead. Open question 3 asks whether to allow it; the alternative is the approved short style, "Wed 9 Dec".
  - The Bid admin greeting stays a widget the person can turn off. The date shows either way.
- **Recommendation: A**, the date only.
- **Alternatives:**
  - B: the date plus the person's role or organisation ("Fulfilment · Wednesday 9 December").
  - C: no masthead line.

### DI3. Headline figures in Montserrat

- **Element:** the value in the kit metric cell (`packages/ui/src/lax/metric-cell.tsx`), used by the staff `MetricStrip` and `StatGrid` and by Bid client's At a glance.
- **Before:** Outfit semibold: 20px in staff, 28px on client pages. LAX Account's own figures (`FIGURE_LARGE` and `FIGURE_MEDIUM` in `apps/account/src/components/account-ui.tsx`) are already Montserrat, so the family has two figure voices today.
- **After:**
  - Font and figures: Montserrat (`font-lax-display`) semibold, tabular lining figures, letter-spacing -0.01em.
  - Size: the staff Overview's metric strip steps from 20px to 24px. Record pages keep 20px, and client pages keep 28px.
  - Outfit stays for every other number: tables, chips, rows, money in lists.
  - This is the voice the public sites already use for display figures: the countdown panel's closing time, hammer prices on past-sale cards and calendar dates.
- **Products and reach:** the metric cell is shared, so the face changes wherever it appears, not only on dashboards:
  - Bid admin and LAX Admin: dashboard metric strips, the metric strips above staff lists (`list-page.tsx`) and the record-page `StatGrid`.
  - Bid client: At a glance.
  - Account: unchanged, because it is already Montserrat.
  - The 24px step applies to the Overview strip only.
  - Bid client's "Consignments by stage" counts are their own component, not metric cells, so they stay Outfit beside a Montserrat At a glance. Open question 7 asks whether they follow.
- **Standard change:** staff standard CRF-12 changes from "page titles (Montserrat, the only Montserrat in the tools)" to "page titles and headline figures in metric cells". The 24px figure falls under the existing "no text above 20px except on the dashboard's KPI values".
- **Risk:** low.
  - Montserrat figures are slightly wider. The cell already steps a long figure down in a narrow cell; check "£261,900.00" at 375px.
- **Recommendation: A** as described.
- **Alternatives:**
  - B: Montserrat on client pages only, with staff staying Outfit.
  - C: Outfit everywhere, which moves Account's figures to Outfit instead.

### DI4. One hatched face in each empty-state drawing

- **Element:** the shared drawing set, `LaxIllustration` (`packages/ui/src/components/ui/lax-illustration.tsx`), used by the staff and public empty, no-results and error states.
- **Before:** line drawings only.
- **After:** each drawing gets at most one face filled with the LAX hatch.
  - **The pattern:** the placeholder's 45° hatch, at the drawing's own line weight and colour, with 7-unit spacing (about 4px at staff size) and 55% opacity.
  - **Hatched faces:**
    - Picture surfaces, read as "the picture would be here", which is the placeholder's meaning: the frame's canvas, the easel's canvas, the askew frame's canvas, and the inner frame under the magnifier.
    - Shaded side faces, read as engraving shade: the plinth's side and the parcel's side.
  - **Left as they are:** lock, ledger, gavel and ticket, where a hatched face would hide detail or has no natural place.
  - The drawing's existing fade-in is unchanged.

![The drawing set, today and with one hatched face, light](assets/dashboard-lax-identity/illustrations-light.png)
![The same, dark](assets/dashboard-lax-identity/illustrations-dark.png)

- **Products:** every product, because the drawing set is shared and a shared pattern changes everywhere or nowhere. That covers both staff tools, Bid, Shop, lax.art and LAX Account.
- **Precedent:** Bid's press cards already pair a line drawing with the same 45° hatch (`press-type-placeholders.tsx`). They keep their own drawings and are not changed here.
- **Risk:** medium. It changes a shared visual, so it needs explicit approval rather than riding along with dashboard work.
  - The image placeholder component and its look are not touched. The hatch in a drawing is clearly illustration, not a picture frame.
- **Recommendation: A**: picture surfaces plus the two shade faces.
- **Alternatives:**
  - B: picture surfaces only. The plinth, the staff tools' most common empty state, would then stay bare.
  - C: no change.

### DI5. Sparklines in ink

- **Element:** `Sparkline` (`packages/ui/src/lax/sparkline.tsx`) inside the metric cell.
- **Before:** the line and its area are coloured by the metric's tone: green, amber, red, or grey for neutral.
- **After:**
  - The line is ink (`--lax-fg`) at 1.5px, with its area at the same ink faded, and the end dot in ink.
  - Tone stays where it is spoken: the change chip (arrow, percentage, sentence), the icon colour, and the top bar on an attention or critical metric.
  - A metric with a tone but no comparison no longer shows tone as colour alone.
- **Why:**
  - Ink on paper is the LAX look.
  - It matches LAX Account's approved charts, which use one ink series with no accent and no teal.
  - It removes a colour-only signal, which WCAG 1.4.1 does not allow.
- **Products and reach:** the sparkline is shared, so it changes wherever it appears: the Bid admin Overview, the metric strips above staff lists, and any client or LAX Admin page that shows a sparkline.
- **Standard change:** DSH-2's "a sparkline, coloured by the metric's tone" becomes "a sparkline in ink; tone on the change chip, icon and top bar".
- **Risk:** low. A glance at the strip shows less colour. Flagged metrics keep their top bar.
- **Recommendation: A** as described.
- **Alternatives:**
  - B: draw the line in the product accent (navy in Bid). Rejected: an accent may mark identity, never data.
  - C: no change.

### DI6. LAX Account counts in the kit order

- **Element:** the three summary counts in Account's Your collection card (`apps/account/src/components/collection-card.tsx`).
- **Before:** the figure on top and the label under it ("26 / Works owned").
- **After:** the label on top and the figure under it, like every kit metric cell. Sizes and fonts are unchanged.
- **Products:** LAX Account.
- **Risk:** very low.
- **Recommendation: A**.
- **Alternative:** move the kit to figure-first everywhere. Rejected: it would change every staff metric to match one card.

### Which move lands where

| Move | Bid admin | LAX Admin | LAX Account | Bid client Home |
| --- | --- | --- | --- | --- |
| DI1 LAX mark in the shell | yes | yes | (already has its lockup) | (already has its lockup) |
| DI2 Masthead date | yes | yes, plus the greeting | yes | yes |
| DI3 Montserrat figures | yes, 24px | when it has metrics | already | yes |
| DI4 Hatched drawings | yes | when a state shows | yes | yes |
| DI5 Ink sparklines | yes | when it has metrics | already ink | when shown |
| DI6 Count order | n/a | n/a | yes | n/a |

## Considered, not recommended

| Idea | Why not |
| --- | --- |
| An accent hairline across the top of the page or under the title | It adds the accent to a new place. In Account that breaks the approved four places for teal, and in staff it adds colour to a data tool. The family bar's accent underline already does this job on client pages. |
| Paper texture or tint behind dashboards | Paper is lax.art's and Shop's warm surface for artworks. On a work page it lowers contrast and fights the tables. The hatch in DI4 is the one texture. |
| Count-up figures, staggered card entrances or a shimmer | The motion system says staff has no lift or press, removed the table row stagger and leaves count-up unchanged. Dashboards are visited many times a day, and motion there turns into waiting. |
| A time-of-day greeting ("Good morning") | It depends on the clock at render time and changes on a long-open tab. "Good day" and the date carry the same warmth without either problem. |
| A large faint LAX mark in LAX Admin's empty space | It is decoration with no meaning, and it would be the one place the mark is used as a watermark. |
| Product accent on charts | Accents mark identity, never data. Teal must never read as a series, and navy never outside Bid. |

## Mockups

The "after" images below are the real signed-in test pages with the proposed CSS and markup applied in the browser at capture time. Nothing was changed in the product. They show the real components, data, shell and themes. Placement is exact; final spacing is settled in each PR's screenshot review.

### Staff: Bid admin, light

Before:
![Bid admin before, light](assets/dashboard-lax-identity/bidadmin-1440-light-before.png)
After (DI1, DI2, DI3, DI4, DI5):
![Bid admin after, light](assets/dashboard-lax-identity/bidadmin-1440-light-after.png)

### Staff: Bid admin, dark

Before:
![Bid admin before, dark](assets/dashboard-lax-identity/bidadmin-1440-dark-before.png)
After:
![Bid admin after, dark](assets/dashboard-lax-identity/bidadmin-1440-dark-after.png)

### Staff: LAX Admin, light and dark

![LAX Admin before, light](assets/dashboard-lax-identity/laxadmin-1440-light-before.png)
![LAX Admin after, light](assets/dashboard-lax-identity/laxadmin-1440-light-after.png)
![LAX Admin before, dark](assets/dashboard-lax-identity/laxadmin-1440-dark-before.png)
![LAX Admin after, dark](assets/dashboard-lax-identity/laxadmin-1440-dark-after.png)

### Client: LAX Account Home, light and dark

![Account before, light](assets/dashboard-lax-identity/account-1440-light-before.png)
![Account after, light (DI2, DI6)](assets/dashboard-lax-identity/account-1440-light-after.png)
![Account before, dark](assets/dashboard-lax-identity/account-1440-dark-before.png)
![Account after, dark](assets/dashboard-lax-identity/account-1440-dark-after.png)

### Client: Bid workspace Home, light and dark

![Bid client before, light](assets/dashboard-lax-identity/bidclient-1440-light-before.png)
![Bid client after, light (DI2, DI3)](assets/dashboard-lax-identity/bidclient-1440-light-after.png)
![Bid client before, dark](assets/dashboard-lax-identity/bidclient-1440-dark-before.png)
![Bid client after, dark](assets/dashboard-lax-identity/bidclient-1440-dark-after.png)

### Phones, 375px

Order: Bid admin, LAX Admin, LAX Account, Bid client.

![Phones before, light](assets/dashboard-lax-identity/phones-375-light-before.png)
![Phones after, light](assets/dashboard-lax-identity/phones-375-light-after.png)
![Phones before, dark](assets/dashboard-lax-identity/phones-375-dark-before.png)
![Phones after, dark](assets/dashboard-lax-identity/phones-375-dark-after.png)

### States

- **Empty:** DI4 is shown in the drawing sheet and in Bid admin's "No sales coming up" panel.
- **Loading:** the skeletons are unchanged, and the metric skeleton keeps its size at 24px. The page draws the date on the server, so it is present on first paint. A loading shell is not rendered per request, so it shows a date-height bar (`DashboardEyebrowSkeleton`, as tall as the date line) in its place, and the title does not move when the date arrives.
- **Loading, Bid admin Home:** the shell always reserves the action row. Read-only staff have no primary action, so on a phone their page rises by 48px when it loads. This is accepted.
- **Error:** the error states use the "askew" drawing, which gains the hatched canvas.
- **No name on the account:** the greetings fall back as today ("Overview", "Welcome"), and the date still shows.
- **Greeting widget off (Bid admin):** "Overview" with the date above it.

## Open questions

Each question has a default that applies unless the owner chooses otherwise.

1. **LAX Admin greeting.** Should LAX Admin say "Good day, Ruth" like Bid admin? Default: yes, so the two staff tools match.
2. **LAX Account title.** Should it keep "Welcome, Charlotte", or change to "Good day, Charlotte" to match staff? Default: keep "Welcome". It is approved, and it is a client voice rather than a staff one.
3. **Masthead date style.** Should the masthead use the long form "Wednesday 9 December" as a named exception to the one date style, or the approved short form "Wed 9 Dec"? Default: the long form, for the masthead only. It is a heading, not a timestamp.
4. **Masthead content.** Should the line show the date only, or the date plus role or organisation? Default: the date only.
5. **Staff phone bar.** Should it show the mark and the product name, with a narrower search pill, or the mark only? Default: mark and name, so a phone always says which tool you are in.
6. **Hatch reach (DI4).** Should the hatch go on picture surfaces plus the plinth and parcel shade, or on picture surfaces only? Default: picture surfaces plus the shade faces.
7. **Bid client "Consignments by stage".** Should its counts follow the Montserrat figures? Default: no. They are small stage counts in a row, closer to a table than to headline figures.
8. **Staff KPI size.** Should the Overview metric figures step to 24px, or stay at 20px with only the face changing? Default: 24px.

## PR plan

Shared kit first, then each product. Every UI PR passes the screenshot gate: light, dark and 375px, every state, zoomed in on the changed element, with no restyling beyond its move.

1. **Kit figures and sparklines (DI3, DI5).**
   - Changes: `@auction/ui/lax` metric cell value font and the `display` size step; ink `Sparkline`.
   - Docs: CRF-12 and DSH-2 updated in `docs/design/staff-design-standard.md`, and the sparkline note in `docs/DESIGN_SYSTEM.md`.
   - Tests: the metric cell and sparkline class tests.
2. **Kit drawings (DI4).**
   - Changes: the hatch faces in `LaxIllustration`, from one pattern definition shared with `MediaPlaceholder` (pattern geometry exported, not copied).
   - Screenshots: every empty, no-results and error state family in each product.
   - Runs in parallel with PR 1.
3. **Kit masthead (DI2).**
   - Changes: a masthead date format in `@auction/datetime` with tests across zones, and `DashboardEyebrow` in `@auction/ui/lax`, sized by density.
   - Runs in parallel with PRs 1 and 2.
4. **Staff shell mark (DI1).**
   - Changes: `staff-ui` depends on `@auction/branding` for the mark only; `ProductMark` draws it; switcher rows and the phone bar follow; the `theme.css` accent comment is updated.
   - Screenshots: expanded, collapsed and phone, in both tools.
5. **Bid admin Overview.** The masthead date above the greeting, and the metric strip at the display size. Needs PRs 1, 3 and 4.
6. **LAX Admin Overview.** The masthead date and the greeting. Needs PRs 3 and 4.
7. **LAX Account Home (DI2, DI6).** The masthead date and the count order. Needs PR 3.
8. **Bid client Home.** The masthead date. Needs PR 3; the figures arrive with PR 1.

PRs 1 to 3 can run together. Then PR 4, then PRs 5 to 8 two at a time.
