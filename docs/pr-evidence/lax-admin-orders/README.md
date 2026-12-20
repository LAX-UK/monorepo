# LAX Admin: orders, fulfilment and enquiries on the kit

Real routes of `apps/shop-admin` on the local stack (Postgres, Redis, auth, shop-api), signed in as the
local seed administrator. Data is the demo seed (`seed:demo-full`) plus two made-up enquiries
(`sample.one@example.test`, `sample.two@example.test`); no real people. Plan section:
`docs/design/lax-kit-adoption-plan-2.md`, section 10.

`before/` is `main`, `after/` is this branch. File names are `<state>-<light|dark>-<1440|375>.png`.
Reduced motion on, 1x scale, the dev-tools badge hidden.

| State | Route | Result before to after |
|---|---|---|
| `orders-list` | `/orders` | identical |
| `orders-list-empty` | `/orders?q=…` (no match) | identical |
| `orders-list-error` | `/orders` with shop-api stopped | identical. This is the app-level error page, not the list's own error state |
| `order-detail` | `/orders/<id>` (paid order, fulfilment in transit) | identical |
| `order-fulfilment-refused` | the same order, Edit, then "Move on" with no status chosen | identical: one field, so the error is inline only, with no summary |
| `order-fulfilment-refused-tracking` | an order awaiting dispatch, Edit, In transit, tracking number `AB#1`, "Mark in transit" | differs on purpose: two fields (carrier and tracking), so an error summary now sits above the form as well as the inline error |
| `order-cancel-refused` | an order with possession recorded, the line's menu, "Cancel after possession…", then Cancel and refund, refused by the server ("Cancellation period has ended") | differs on purpose: the refusal is now the kit's danger notice (icon, tinted panel) instead of a bare line of red text |
| `enquiries-list` | `/enquiries` (two made-up enquiries) | identical |
| `enquiries-list-empty` | `/enquiries`, search for a sender that does not exist: "No enquiries match" | identical |
| `enquiries-list-error` | `/enquiries` with shop-api stopped | identical. This is the app-level error page, not the list's own error state |
| `enquiry-detail` | `/enquiries/<kind>/<id>` | identical |

The two `*-error` states are the app-level error page that shows when shop-api is stopped: the page
could not load at all, so neither the orders list nor the enquiries list renders. They were not
re-shot here.

Compared pixel by pixel (channel difference over 30): every pair is 0.00% apart, except the
`order-fulfilment-refused-tracking` pairs (5.3% and 5.1% at 1440, 12.0% and 10.4% at 375, all from the
summary) and the `order-cancel-refused` pairs (3.0% and 2.9% at 1440, 12.6% and 13.7% at 375, all from
the notice). The one-field `order-fulfilment-refused` state matches `main` exactly on purpose.

The refused cancel was produced on the real page: with the dialog open, the order's status was changed in
the local database, so the server refused the request and sent its own message back. `before/` was
taken from a worktree of `main` run on the same stack and data.

## Not captured

- **Confirm print dialog and print parties panel**: the plan lists them, but neither has a finding on
  `main` (neither is in the baseline), so they are unchanged. The print parties form has one field, and
  the confirm print dialog already uses the kit's `Notice`.
- **Enquiry reply**: the enquiry screen has no reply form (a reply goes from the staff member's own
  mailbox). Its only form is the one-field note form, which is shown in `enquiry-detail`.
