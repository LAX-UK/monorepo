# Seller payouts: mockups

Static, illustrative mockups for `docs/design/seller-payout-modes.md`. They use the LAX system tokens
(`packages/branding/public/lax-system.css`), Outfit and Montserrat from `packages/branding/fonts`, staff density
for Bid admin and client density for the seller's pages. They are not built from the staff-ui kit; the kit
components are the source of truth. All names, lots, references and account numbers are made up. "Today" in
these screens is Fri 4 Dec 2026. The settings screen is captured in its first-run state, before the values that wait on outside answers are set; every other screen shows a site where they are set.

`index.html` holds every screen. Each capture below is one frame of it, by id. The theme follows the system; set
`data-theme="light"` or `"dark"` on the html element to force one. There is no horizontal scroll at 375 px, and
every button, field, checkbox, radio, switch and tab at 375 px is at least 44 px tall (links inside sentences excepted).

## Main screens: 1440 and 375, light and dark

`{id}-{width}-{theme}.png`

| Id | Screen |
|---|---|
| `list` | Payouts list, Ready to pay view, two rows selected, batch bar |
| `payout-ready` | Payout page, ready to pay |
| `mark-paid-errors` | Mark paid outside Stripe sheet, error summary and inline errors |
| `settings` | Payout settings in the first-run state: holds, settlement start and paid-from accounts not yet set |
| `seller-payout` | The seller's payout page, waiting to be paid, with the draft breakdown |

## Other screens: 1440 light

| File | Screen |
|---|---|
| `list-views-1440-light.png` | Waiting, Needs attention and Automatic views, empty Ready to pay, read-only staff |
| `batch-dialog-1440-light.png` | Batch pay confirm, listing each seller, amount and destination |
| `batch-approval-1440-light.png` | Batch over the batch threshold, asking for approval |
| `pay-dialog-1440-light.png` | Pay with Stripe confirm |
| `pay-dialog-bank-changed-1440-light.png` | Pay with Stripe confirm with the bank-change warning |
| `payout-waiting-1440-light.png` | Waiting: adjustment to approve, Stripe set-up due, a line moved to the next payout |
| `payout-approval-1440-light.png` | Needs a second person's approval, approver's view |
| `payout-sending-1440-light.png` | Sending, with live progress |
| `payout-part-sent-1440-light.png` | Part-sent: one transfer refused, retry or pay the rest outside Stripe |
| `payout-unknown-1440-light.png` | A transfer Stripe hasn't confirmed yet |
| `payout-paid-outside-1440-light.png` | Paid outside Stripe, with the recorded payment |
| `payout-paid-stripe-1440-light.png` | Paid with Stripe, with its transfer |
| `payout-automatic-1440-light.png` | Automatic run due, with Skip this run |
| `payout-attention-1440-light.png` | Needs attention: the seller's bank returned the payout |
| `payout-readonly-1440-light.png` | Read-only role |
| `mark-paid-sheet-1440-light.png` | Mark paid outside Stripe sheet, filled after approval |
| `approval-dialogs-1440-light.png` | Ask for approval; approve outside Stripe; approve an adjustment; requester can't approve |
| `undo-move-dialogs-1440-light.png` | Undo a payment; move a lot to the next payout; already being paid; figures changed |
| `automatic-dialogs-1440-light.png` | Turn on automatic payouts (lists opted-in sellers); pay one seller automatically; change refused while sending |
| `seller-states-1440-light.png` | The seller's payout states |
| `emails-1440-light.png` | Emails: paid outside Stripe, payment details updated, bank couldn't accept the payout |
