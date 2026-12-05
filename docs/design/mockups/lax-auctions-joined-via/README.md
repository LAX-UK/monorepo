# Clients who came from LAX Auctions: mockups

Static, illustrative mockups for `docs/design/lax-auctions-joined-via.md`. They use the LAX system tokens
(`packages/branding/public/lax-system.css`), Outfit and Montserrat from `packages/branding/fonts`, and staff
density. They are not built from the staff-ui kit. The kit components they stand for (filter sheet, filter
chips, `Section` with `KeyValueList` and `EmptyState`, `MetricStrip`) are the source of truth.

All names, emails, counts and dates are made up. The screens are drawn as if it were Fri 26 Feb, with
recording started on Mon 11 Jan. Both dates are illustrative, not a plan.

The tinted column and the outlined section with the "Proposed" tag only mark what this design adds. They are
not part of the design.

`index.html` holds every screen. Each capture below is one frame of it, by id, taken in Playwright Chromium.
The theme follows the system; set `data-theme="light"` or `"dark"` on the html element to force one.

- There is no horizontal scroll at 375 px.
- Every button, tab, field, chip, radio, menu and overview number at 375 px is at least 44 px tall (links
  inside sentences excepted).
- In the filter frame, the existing Identity, Email, Signed up as and Joined sections are drawn folded to keep
  it short. In the product they keep their kit radio groups and date range.
- The selected date preset is drawn as the kit pill chip (ink edge, selected fill, bold). Today the kit marks
  it with the primary button; the design lists that as a follow-up.

## Main screens: 1440 and 375, light and dark

`{id}-{width}-{theme}.png`

| Id | Screen |
|---|---|
| `clients` | Bid admin › Clients, filtered to any LAX Auctions sign-in and sorted by the new "First LAX Auctions sign-in" column. At 375: stacked rows with the meta lines. |
| `client` | A client who joined via LAX Auctions. The header's Joined line, and the "LAX Auctions" section after Organisations in the side panel. |
| `dashboard` | Bid admin overview for Client services: Your work, Your numbers, then the "LAX Auctions" strip. |

## Other screens

| File | Screen |
|---|---|
| `filter-1440-light.png`, `filter-375-light.png` | Filter sheet: the "LAX Auctions" section with its "Recorded from" hint, and the "First LAX Auctions sign-in" range with "This week" selected |
| `states-1440-light.png`, `states-375-dark.png` | Every state: the column's four cells; phone rows for joined-but-not-finished, existing and nothing recorded; the client page section for an existing account, a joined-but-not-finished account and no record; the overview strip loading, failed and at zero; and what shows before the start date is set |
