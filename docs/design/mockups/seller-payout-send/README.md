# Seller payout send: screens as built

Captured from the real staff components (the payouts list, its payout panel and the Send now dialog) in the staff shell, rendered with made-up sellers, lots and amounts. The data was fixed for the capture; nothing here is a real payout. Each at 1440 and 375, light and dark: `{id}-{width}-{theme}.png`.

| Id | Screen |
|---|---|
| `list` | Payouts list with a Sending payout among scheduled, failed and in-transit ones |
| `panel-sending` | The panel of a payout whose transfers are being sent |
| `panel-part-sent` | A payout that stopped part-sent: "£1,900.00 of £2,850.00 sent · 1 transfer refused", with Retry |
| `panel-part-sent-held` | The same with a lot held: "… · 1 lot held: dispute opened on lot 27" |
| `dialog-send-now` | The Send now dialog: "3 transfers, each from its buyer's payment" |

The sentence in the failure notice is the one the send writes. A lot held for a dispute or refund while the payout was being paid is named there; the panel's "Not in this payout" list shows only sales held for a missing agreement fact, so it does not yet list such a lot.
