# lax account: sellers see refunds on their payouts

Playwright screenshots (2x) of the real Selling › Payouts, Selling › Sales and Money components
rendered from fixtures through the real view-model builders, `{page}-{state}-{width}-{theme}.png`.

States: `no-refund`, `under-review` (a refund is being checked: "On hold: a refund is being checked",
figures unchanged), `reviewed` (a payout lowered to £340.00 with "refunded £60.00", plus one cancelled
after a full refund). Money shows "Refunded to buyers" in the `reviewed` state.
