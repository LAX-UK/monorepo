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
| `orders-list-error` | `/orders` with shop-api stopped | identical |
| `order-detail` | `/orders/<id>` (paid order, fulfilment in transit) | identical |
| `order-fulfilment-refused` | the same order, Edit, then "Move on" with no status chosen | differs on purpose: an error summary now sits above the field, with the same sentence as the inline error |
| `enquiries-list` | `/enquiries` | identical |
| `enquiries-list-empty` | `/enquiries?status=closed` | identical |
| `enquiries-list-error` | `/enquiries` with shop-api stopped | identical |
| `enquiry-detail` | `/enquiries/<kind>/<id>` | identical |

Compared pixel by pixel (channel difference over 30): every pair is 0.00% apart from the four
`order-fulfilment-refused` pairs (6.8% and 6.9% at 1440, 13.9% and 15.3% at 375, all from the summary).

## Not captured

- **Order action failure notice** (cancel after possession refused): needs a payment-side failure that
  the fixture data cannot produce. Covered by a test that checks the message shows in an alert and the
  dialog stays open (`order-line-menu-gallery.component.test.tsx`).
- **Confirm print dialog and print parties panel**: the plan lists them, but neither has a finding on
  `main` (neither is in the baseline), so they are unchanged. The print parties form has one field, and
  the confirm print dialog already uses the kit's `Notice`.
- **Enquiry reply**: the enquiry screen has no reply form (a reply goes from the staff member's own
  mailbox). Its only form is the one-field note form, which is shown in `enquiry-detail`.
