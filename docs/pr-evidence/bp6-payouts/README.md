# BP6 evidence: payouts and Stripe Connect

Every shot is at 1440 and 375 px, in light and dark, from a production build of lax bid running
against the local stack the browser gates use (Postgres and Redis seeded with `db:seed:local`, the
API on :3001, the auth app on :3003). Signed-in pages use the saved e2e session of the documented
seed account (`apps/web/e2e/auth.setup.ts`, project `setup-buyer`) inside the real client shell. The
cookie banner was dismissed with "Reject all" (necessary cookies only) before each capture.

| File prefix | What it shows |
|---|---|
| `organisation-payouts-loading` | The real `/organisation/payouts` route, acting as the seeded organisation (Northbank Gallery), while its own `loading.tsx` is showing |
| `payout-setup-loading` | The real `/selling/payout-setup` route, acting as the seeded personal account, while its own `loading.tsx` is showing |
| `compliance-strip-before` / `compliance-strip-after` | The compliance status strip before (`origin/main`) and after this PR, with each tone it can show |

## How the loading states were captured

Each loading shot is a hard navigation to the real route with only that page's own data held back,
so the shell and layout render normally and the route's `loading.tsx` stays on screen until the
shot is taken. The server's API calls go through a small pass-through proxy that waits on the page's
own calls and nothing else: `GET /legal-entities/payout-account` for organisation payouts and
`GET /kyc/status` for payout setup. Holding the layout's calls instead shows the parent route's
skeleton, not the page's.

The two routes draw the same skeleton (`ConnectPageSkeleton`) and differ in the label read to
assistive technology ("Loading payouts" / "Loading payout setup"), so the two sets differ by the
shell around them (organisation header and tabs on one, the personal selling shell on the other),
not by the skeleton.

## Compliance strip

`ComplianceStatusStrip` is not mounted by any route today (`DashboardComplianceStrip` has no
importer), so there is no real page to shoot it on. The strip shots render the real component, from
`origin/main` for "before" and from this branch for "after", on a temporary page inside the same
signed-in client shell, with fixture props. That page was not committed.

Tones shown: info (Identity, not verified), warning (Payouts, setup needed), danger (Email,
bouncing), and all three together. The `ok` tone is never drawn: the strip filters out every pill
whose tone is `ok` ("only what needs doing is shown"), so a strip whose pills are all fine renders
nothing. The last block in each shot is that case.

Measured on the "Payouts / Setup needed" pill (computed styles):

| | Before | After |
|---|---|---|
| Height | 36px | 36px; 44px at 375 (client density on a phone) |
| Icon | 14px | 16px |
| Gap between icon, label and badge | 8px | 6px |
| Horizontal padding | 12px (`px-3`) | 16px (`px-3.5`, `px-4` in client density, which the client shell uses) |
| Vertical padding | 6px | none; the height is fixed |
| Hover | brightness 105% | overlay (`lax-overlay-hover`) |
| Press | none | scale 0.98 while held (`lax-press`) |

These come from `ButtonLink` (`variant="secondary"`) and are intended kit behaviour. Hover and press
cannot be seen in a still, so they are not in the shots.

## Not captured

- The live Stripe embedded components on both pages: they need a Stripe test account, which this
  environment does not have. The pages render their "not available in this environment" state.

The KYC banner changes only how the amount is formatted (same text for every whole-penny value; an em dash for a missing amount). Its states are covered by kyc-verification-banner.test.tsx rather than screenshots.
