# Clients who came from LAX Auctions: mockups

Static, illustrative mockups for `docs/design/lax-auctions-joined-via.md`. They use the LAX system tokens
(`packages/branding/public/lax-system.css`), Outfit and Montserrat from `packages/branding/fonts`, and staff
density. They are not built from the staff-ui kit; the kit components are the source of truth. All names,
emails, counts and dates are made up. The screens are drawn as if it were Fri 26 Feb, with sign-ins recorded
from Mon 11 Jan; both dates are illustrative, not a plan.

The tinted "LAX Auctions" column and the outlined card with the "Proposed" tag only mark what this design
adds. They are not part of the design.

`index.html` holds every screen. Each capture below is one frame of it, by id, taken in Playwright Chromium.
The theme follows the system; set `data-theme="light"` or `"dark"` on the html element to force one. There is
no horizontal scroll at 375 px, and every button, tab, field, chip, radio and dashboard number at 375 px is at
least 44 px tall (links inside sentences excepted). In the filter frame the existing Identity, Email, Signed up as and Joined sections are drawn folded to keep it short; in the product they keep their kit radio groups and date range.

## Main screens: 1440 and 375, light and dark

`{id}-{width}-{theme}.png`

| Id | Screen |
|---|---|
| `clients` | Bid admin › Clients filtered to "LAX Auctions: signed in", with the new column (stacked rows with a meta line at 375) |
| `client` | A client who joined via LAX Auctions: header Joined line and the "LAX Auctions" card in the account context rail |
| `dashboard` | Bid admin overview for Client services, with the "LAX Auctions" card (this week, this month) |

## Other screens

| File | Screen |
|---|---|
| `filter-1440-light.png`, `filter-375-light.png` | Filter sheet: the "LAX Auctions" section with its "Recorded from" hint, and the "First signed in to LAX Auctions" range |
| `states-1440-light.png`, `states-375-dark.png` | Every state: the column's four cells and its tooltips; the client card when an existing account started using it, when sign-in isn't finished, and when nothing is recorded; the dashboard card loading, failed, at zero and before recording starts |
| `atg-1440-light.png` | The sale page's ATG card with the "Registered on LAX Auctions" row, marked as a placeholder that waits on ATG |
