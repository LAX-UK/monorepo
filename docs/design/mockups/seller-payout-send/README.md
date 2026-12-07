# Seller payout send: screens as built

Captured from the real staff components (the payouts list, its payout panel and the Send now dialog) in the staff shell, rendered with made-up sellers, lots and amounts. The data was fixed for the capture; nothing here is a real payout. Each at 1440 and 375, light and dark: `{id}-{width}-{theme}.png`.

| Id | Screen |
|---|---|
| `list` | Payouts list with a Sending payout among scheduled, failed and in-transit ones |
| `panel-sending` | The panel of a payout whose transfers are being sent |
| `panel-part-sent` | A payout that stopped part-sent: "£1,900.00 of £2,850.00 sent · 1 transfer refused", with Retry |
| `panel-part-sent-held` | The same with a lot held: "… · 1 lot held: dispute opened on lot 27" |
| `panel-held-lot-list` | The part-sent panel scrolled to the lots left out of the payout |
| `dialog-send-now` | The Send now dialog: "3 transfers, each from its buyer's payment" |

The held lot's reason in the list of lots is a fixture value; the sentence in the failure notice is the one the send writes.
