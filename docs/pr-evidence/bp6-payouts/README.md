# BP6 evidence: payouts and Stripe Connect

Captured at 1440 and 375 px, light and dark, from a production build of lax bid with a temporary
fixture page (not committed) that renders the real components with made-up data.

| File prefix | What it shows |
|---|---|
| `kyc-banners-and-compliance-strip` | KYC banner (required, in review, proactive) and the compliance strip with warning pills |
| `organisation-payouts-loading` | `organisation/payouts/loading.tsx` (PageSkeleton around ConnectPageSkeleton) |
| `payout-setup-loading` | `selling/payout-setup/loading.tsx` |

Not captured:

- The live payout setup and organisation payouts pages, and the Stripe embedded component: they need
  a signed-in session, a database and a Stripe test account, none of which exist in this
  environment. The loading routes are the only part of those pages this PR changes visually.
- The cookie banner appears at the bottom of each shot; it is not part of this change.
