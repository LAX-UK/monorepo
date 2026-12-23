# Re-invoice after a credit note: screenshots

Shots of the Buyer default card's New invoice row and the buyer's purchase page, from the fixture
pages `/dev/reinvoice` and `/dev/reinvoice/purchase` on the PR branch `books/pr7-reinvoice`, taken
with `scripts/real-page-shots.mjs`. One file per state and viewport:
`reinvoice-<state>-<width>-<scheme>.png`, at 1440 light, 1440 dark and 375 light.

States: available, not-available (with its reason), no-permission, confirm (the dialog when the
buyer has not paid, with a reason typed), confirm-paid (the dialog when the buyer has already paid:
an "Already paid" row, no amount in the sentence), saving, error (a refusal kept in the dialog),
done (no Claimable row once the sale is invoiced again), purchase (the buyer's page: the new
invoice, and the cancelled one listed once as replaced, with its credit note).

Retaken with the code of the second review fixes: done, confirm and confirm-paid. Confirm (no
money) is retaken again with the third review's dialog sentence and reason example.

Ninth round (PR head after the money review fixes): new shots at 375, light and dark, at 2x, one
card each, from `/dev/reinvoice?only=<state>`: money-on-hold, account-cannot-pay,
money-refund-pending, money-part-refunded, and done-no-permission (a new invoice that exists, as
someone without finance access sees it: the number only). no-permission is retaken at 375 light
and dark: it is now the reduced read (state only), with no buyer, no money and no reason. Checked
at 375 with no horizontal overflow in light and dark. The older 1440 shots and the 375 dark ones not
listed here were not retaken.
