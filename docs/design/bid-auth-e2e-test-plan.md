# LAX Bid and sign-in: end-to-end test plan on the test environment

Status: **plan for owner approval, docs only** (2026-11-24; revised the same day after review to add
LAX Account, the audit regressions and the two-run exit rule). Nothing in this document has been run.
It is the "full end-to-end test on the test environment" that the production cutover plan makes a
blocking gate: `docs/design/bid-production-cutover.md` (on the PR #1702 branch,
`docs/bid-production-cutover`, not yet on `main`), section 6 (last paragraph) and
section 7, step **P5**. It also closes the "Credentialed completion" column of
`docs/runbooks/bid-hosted-login-parity-audit.md`, which is still empty for all 12 rows.

Every flow below was inventoried from the code on `main` (`c334af8f`, 24 Nov 2026): the web app
router (`apps/web/src/app`, 232 pages and 45 route handlers), the API route families
(`apps/api/src/routes`, mounted in `apps/api/src/app.ts`), the hosted sign-in pages
(`apps/auth/src/container/mount-hosted-auth-pages.ts`, `packages/auth/src/hosted-auth/pages/`),
the worker jobs users notice (`apps/worker/src/workers/`, `packages/queues/src/registries/`) and the
websocket server (`apps/ws`). No test environment, database or third-party dashboard was read.

---

## Summary for the owner

- **About 3 working days in total.** Half a day to prepare data, accounts and flags. 1–2 hours
  for the automated part, which a cloud job can run headless. About **8 hours of hands-on P0
  testing per run**, and **every P0 flow must pass on two runs in a row** (section 1). Then about
  6 hours for P1 and 3 hours for P2. P2 can follow the cutover.
- **Three audits gate this plan too.** Every P0 and P1 finding in the sign-in and Account, Bid
  journey, and payments and staff audits has a named regression flow in section 4R. The cutover
  cannot go ahead while any of them is open.
- **LAX Account is tested in full** (section 4X), not only where Bid links to it. The sign-in
  service (2FA, backup codes, step-up, magic link) launches whatever D1 decides.
- **Today's automated tests do not prove the core journey on test.** No CI run places a bid
  through the browser. `apps/web/e2e/bid-flow.spec.ts` skips unless `PLAYWRIGHT_LIVE_LOT_PATH` is
  set, and no workflow sets it. Bid never completes a two-step (TOTP) code, an email verification
  or a password reset in a browser test. No Stripe payment is completed in a Bid test. Websocket
  updates, outbid, sealed, absentee, reserve and extension have unit tests only. The worker is not
  started in any browser CI. Most P0 rows are therefore **manual** in this first run (section 5).
- **The only Bid user flow already checked against test every night** is the sign-in round trip in
  `scripts/ci/verify-bid-web-bff-roundtrip.mjs`, run by `.github/workflows/identity-staging-acceptance.yml`.
  Plus `public-a11y.spec.ts` (`.github/workflows/public-a11y-nightly.yml`) and the HTTP-only deploy
  smoke (`scripts/ci/staging-deploy-smoke.mjs`).
- **Test must first be set to production's launch values.** On test, strict bid eligibility, KYC
  onboarding and full buyer onboarding are **on** when unset. In production they are **off** when
  unset (`packages/domain/src/strict-bid-eligibility-rollout.ts`,
  `apps/web/src/lib/kyc/identity-onboarding-rollout.server.ts`). Cutover section 4.2 says set them
  explicitly. Run the P0 set with the values production will have (open question Q1).
- **Some things cannot be proven on test:**
  - There is **no ATG staging endpoint** (`docs/integrations/atg.md`, "Staging (later)"). An ATG
    check on test would hit ATG's production GAP with a "Private test" sale. That needs your
    explicit go (Q6).
  - Test sends **real email through Postmark to real recipients**, and has no mail sink
    (`docs/runbooks/auth-go-live-rollout.md`, about lines 171–181). Use only inboxes you control.
  - Test runs LAX Account, so the account pages will work on test even if production launches
    without it (cutover decision **D1**).
- **No real personal data.** Use synthetic names, plus-addressed inboxes you own, Stripe test
  cards, and Veriff's Test integration. Seeded accounts use the `SEED_ACCOUNT_PASSWORD` secret.

---

## 1. Scope and exit criteria

**In scope:**
- Bid web (`test.lax.bid`) and its BFF (`apps/web/src/app/api/auth/*`, `apps/web/src/app/api/bff/[...path]/route.ts`).
- The issuer (`test-auth.lax.bid`).
- api, ws and worker, plus the third parties Bid calls on test: Stripe test mode, Veriff Test,
  Postmark, and ATG only if Q6 says yes.
- LAX Account (`test-account.lax.bid`) in full: sign-in, 2FA and backup codes, step-up, signed-in
  devices, email change, organisations, data download and deletion (section 4X).
- Bid staff admin, including the staff 2FA policy switch, roles, read-only and finance actions.
- LAX shop and shop admin (`test-shop.lax.bid`, `test-shop-admin.lax.bid`) **only** for the
  audit regressions that touch them (R-AA3, R-PS4 to R-PS8). Everything else in the shop stays out
  of scope.

**Out of scope:**
- Shop, lax.art and Shop Admin, which have their own checklists (`docs/runbooks/shop-live-qa-checklist.md`).
- Load testing (`docs/LOAD_TESTING.md`).
- The database rehearsal, which is cutover section 6.

**Candidate:** every component on test runs the **promotion candidate SHA**, the one that will go
to `release` (cutover P7). Readiness on each host reports `release=<sha>`. Any fix found by this
plan means a new SHA and a re-run of the P0 rows it touches.

**Exit criteria (P5 sign-off).** All of these, on the final candidate SHA:
1. **Every P0 flow passes twice in a row on test.** Run 1 and run 2 are separate sittings, at least
   an hour apart, each on fresh data (a new `E2E` sale and new `+e2e` sign-ups). A failure resets
   that flow's count to zero. A fix means a new SHA; then every P0 flow in the affected area
   (the same section 4 table, plus every R row) runs twice more.
2. **No open P0 or P1.** Every P0 and P1 audit finding has its fix merged and its section 4R flow
   passing (twice, as rule 1, because all R rows are P0 for this gate). No P0 or P1 bug raised
   during the runs is still open. A P1 *flow* that cannot be run at all (for example ATG if Q6 is
   no) is marked "not run" with the owner's written reason; that is not a waiver for a defect.
3. **Hosted-login parity checklist signed.** All 12 rows of
   `docs/runbooks/bid-hosted-login-parity-audit.md` have "Credentialed completion" ticked, and the
   owner has signed the file (name and date).
4. Sentry for test shows no new error classes during the runs, and `/admin/failed-jobs` is empty
   or every entry is explained.
5. Both runs are recorded in the run log (section 8): SHA, flag values, time, tester, and evidence
   for each row.

---

## 2. Environment and test data

### 2.1 Hosts

Use the hyphenated hosts. Some docs use other spellings.

| Host | What runs there |
| --- | --- |
| `test.lax.bid` | web and BFF (`/api/health/ready`) |
| `test-auth.lax.bid` | issuer |
| `test-api.lax.bid` | api |
| `test-ws.lax.bid` | websocket |
| `test-account.lax.bid` | LAX Account |
| `test-media.lax.bid` | media |

Two docs have wrong host names:
- `docs/architecture/06-deployment.md` says `test.auth.lax.bid`.
- `docs/runbooks/kyc-veriff-e2e-checklist.md` lists Veriff webhooks on `api.test.lax.bid`. The
  real API host is `test-api.lax.bid`. Check that the Veriff Test integration points there (E-04).

"Staging" in workflow names (`identity-staging-acceptance`, `run-staging-seed-if-empty.mjs`) means
this same test environment.

### 2.2 Environment readiness (run first; about 1 hour; owner or ops)

| ID | Check | How | Run by |
| --- | --- | --- | --- |
| E-01 | Candidate SHA on all components | Dispatch `.github/workflows/app-deploy-test.yml` with `git_sha`. Readiness `release` must equal the SHA on test-api, test-auth, test-ws and `test.lax.bid/api/health/ready`. | Cloud / owner |
| E-02 | Flags at production launch values | GitHub `test` variables, then `.github/workflows/terraform-apply-test.yml`. Set `STRICT_BID_ELIGIBILITY_ENABLED`, `KYC_ONBOARDING_ENABLED` and `FULL_BUYER_ONBOARDING_ENABLED` to the values production will have (Q1). The other values come from the cutover section 4.2 table. Exceptions on test: `ALERTS_SEND_MODE=dry_run` for W-03, and `ATG_SYNC_ENABLED` per Q6. | Owner |
| E-03 | Stripe test-mode webhooks | Endpoints `https://test-api.lax.bid/webhooks/stripe/{payments,connect,transfers}`. The payments endpoint also subscribes to `checkout.session.expired`, `payment_intent.requires_action` and `customer_cash_balance_transaction.created` (`docs/runbooks/xero-stripe-payment-setup.md`). Send a test event from the Stripe dashboard and expect 200. | Owner |
| E-04 | Veriff Test webhooks | `https://test-api.lax.bid/webhooks/veriff/{decision,event,watchlist-screening}`. An unsigned POST returns 400 or 401, not 500. | Owner |
| E-05 | Seeded data present | Run `.github/workflows/worker-task-test.yml` with task `demo-full`, then `check-accounts`. Both are idempotent (`docs/runbooks/demo-seed.md`). demo-full moves its sale dates to the run time; run it the day before. | Cloud / owner |
| E-06 | Test inboxes | One owner-controlled mailbox with plus addressing, e.g. `<owner-box>+e2e-buyer1@…`. Seeded `@lax.bid` addresses cannot be read, and real mail goes out from test. | Owner |
| E-07 | Staff TOTP | Staff two-step is on for test (migration 0205; the dev seed relaxes it only on local databases, `packages/db/src/seed/dev/dev-two-factor-policy.ts`). Enrol TOTP for `check-admin@` and the staff test accounts on your phone, **except `staff-compliance@`**, which stays unenrolled until R-AA3. Optionally save one account's TOTP secret as a GitHub secret for the cloud job (section 6). | Owner |
| E-08 | Baselines | Note Sentry's issue count, the `/admin/failed-jobs` count and the Postmark activity count, to compare against at the end. | Owner |

### 2.3 Accounts

All accounts are seeded unless marked new. The password is the `SEED_ACCOUNT_PASSWORD` secret.

**Test data rule.** Use only the seeded accounts, organisations and sales below, plus what the
run itself creates (the `E2E` sale and its lots, and `+e2e` sign-ups where a flow must create a
new account). Never type a real person's name, address, phone or card. Use synthetic names such
as "Test Buyer One", Stripe's test cards and Veriff's Test flow. Never delete or change the
password of a seeded account; deletion and email-change flows use `+e2e` accounts only.

| Purpose | Account | Source |
| --- | --- | --- |
| Admin (prefer on shared test) | `check-admin@lax.bid` | `packages/db/src/seed/check/check-accounts.ts` |
| Buyer with verified identity | `check-client@lax.bid` | same |
| Empty states | `check-new-person@lax.bid` | same |
| Signed-in devices | `check-devices@lax.bid` | same |
| Client, KYC approved | `user1@lax.bid` | `packages/db/src/seed/dev/legacy-demo-seed.ts` |
| Email not verified | `unverified@lax.bid` | same |
| KYC states | `kyc-pending@`, `kyc-rejected@` | same |
| Suspended | `suspended@lax.bid` | same |
| Onboarding not finished | `onboarding-incomplete@lax.bid` | same |
| Organisation roles | `estate-owner@` (owner), `gallery-admin@`, `gallery-finance@`, `buyer-agent@`, `consignor@`, `viewer@` | same; `apps/web/e2e/helpers/auth.ts` |
| Bidders and payers | `bidder@`, `collector@`, `pay-buyer@` (has invoices), `held-buyer@` (won without KYC, invoice held) | `packages/db/src/seed/demo/demo-topup-ids.ts` |
| Staff roles | `staff-auction-mgr@` (sales_manager), `staff-catalogue@` (cataloguer), `accountant@` (finance), `staff-ops@` (fulfilment), `staff-readonly@`, `staff-support@` (client_services), `staff-clerk@` (saleroom_clerk), `staff-compliance@` (compliance) | seeds above |
| Fresh sign-ups (new) | `<owner-box>+e2e-new1@…`, `+e2e-new2`, `+e2e-sell`, `+e2e-org` | created during the run |
| Google sign-in (new) | an owner-controlled Google account with no personal data | Apple is off on test (no credentials) |

### 2.4 Sales and lots

The seeded sales are not enough on their own. The base seed is anchored to 25 Aug 2026
(`packages/db/src/seed/dev/demo-seed-clock.ts`), so it is stale on test. The demo-full sales
(`packages/db/src/seed/demo/demo-full-catalogue.ts`) are dated relative to the run, but their lot
end times are not under our control.

Staff therefore create a dedicated **private** test sale as flow A-01. That also tests the sales
admin. Name it `E2E <date>`.

**Timed online sale**, closing in a staggered way from about 90 minutes after creation:

| Lot | Purpose | Setup |
| --- | --- | --- |
| L1 | Plain English, winner pays by card | Low estimate, no reserve |
| L2 | Reserve not met | Reserve above the bids you will place |
| L3 | Reserve met | Reserve below the bids |
| L4 | Anti-sniping | Default policy: 2-minute window, 30-second extension (`packages/validators/src/bid-anti-sniping-policy.ts`). Bid in the last 2 minutes. |
| L5 | Absentee / maximum bid against a manual bid | |
| L6 | Buy now | `buy_it_now` (`packages/bidding-runtime/src/strategies/buy-it-now.strategy.ts`) |
| L7 | Sealed | Only a sealed lot is not refused by the English-only lock; see the note below |
| L8 | Bank-transfer rail | Hammer above £10k (`docs/runbooks/buyer-payment-flow.md`) |
| L9 | Unsold, for re-offer | |
| L10 | Dispute | Paid with Stripe's dispute test card |
| L11 | Organisation as seller | Seller is the seeded estate organisation (`estate-owner@`); won and left unpaid until R-PS1 is done |
| L12 | KYC threshold | No reserve; used by `kyc-pending@` for R-BJ7 |
| L13 | Pay several | Two lots won by `bidder@`, paid in one combined checkout, then disputed (R-PS3) |
| L14 | Proxy tie-breaks | No reserve; used by `user1@` and `bidder@` for R-BJ3 and R-BJ5 |

**Hybrid (saleroom) sale** with 3 lots for live bidding, telephone, paddle and the display screen.
The seeded hybrid sale `e1000003-…` can be used if it has been reset.

**Note on auction types.** The web hides non-English bidding unless
`NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS=false` (`apps/web/src/lib/feature-flags/english-only-auctions.ts`,
used in `apps/web/src/app/(marketing)/lot/[slug]/[id]/page.tsx`). By default only English and
buy-now can be bid on. Dutch and sealed lots show an "unsupported" message. Test the lock as it
will be in production (Q2). Test sealed **price masking** (cutover G1) whatever the lock.

### 2.5 Stripe test cards

All are standard Stripe test-mode cards. Use them only with test keys; test refuses live keys
when `APP_ENV=test`.

| Card | Result |
| --- | --- |
| `4242 4242 4242 4242` | Succeeds |
| `4000 0025 0000 3155` | Requires 3-D Secure |
| `4000 0000 0000 9995` | Declined (insufficient funds) |
| `4000 0000 0000 0259` | Succeeds, then opens a dispute |

Bank transfer uses `gb_bank_transfer` test funding from the Stripe dashboard.

### 2.6 Reading emails on test

There are three ways:
- Your plus-addressed inbox.
- Postmark → Activity for the test server.
- With the owner database address, `email_outbox` (`packages/db/src/schema/email.ts`: `template`,
  `vars`, `status`).

Every email check in this plan records the **template name** from
`packages/email/src/templates/types/*`. Template names are a stable way to match.

---

## 3. Legend

- **P0:** must pass for the cutover. **P1:** must pass once, with no open defect; a flow that cannot run needs the owner's written reason. **P2:** can follow
  the cutover.
- **Run by:**
  - **Cloud:** a headless job against test can run it (section 6).
  - **Owner:** needs your browser, phone, inbox, Google account or a third-party dashboard.
  - **Ops:** needs the owner database address or infrastructure access.
- **Coverage:**
  - The existing automated test that covers the flow, and where it runs:
    - **PR:** `e2e-pr.yml`, on a local stack.
    - **Weekly:** `e2e-stabilization.yml`, on a local stack with ws and no worker.
    - **Nightly-test:** against test.
    - **Int:** an integration test, run in CI against a database.
  - **Gap** means no automated test drives this flow end to end.
- **Automated or manual.** A row is **automated** when "Run by" is Cloud: the spec named in
  Coverage runs it, and section 6.3 gives its tier tag (`@smoke`, `@journey`, `@roles`, `@a11y`,
  `@optin`; see `apps/web/e2e/README.md`, "Test tiers"). Every other row is **manual**: the tester
  follows "Steps → expected" on test, signed in as the account named, using only the data in
  section 2. A row marked "new spec" names the Playwright spec to write and its tier tag; until it
  exists the row is run by hand.
- **Expected result** is the text after the arrow in "Steps → expected". Anything else is a fail.
- Spec paths are under `apps/web/e2e/` unless a full path is given.
- Integration test names without a directory (for example `drizzle-bid-invoice.repository`) are
  `packages/persistence/src/repositories/<name>.integration.test.ts`. Names that start with
  `payment/`, `disputes/`, `payout/` or `organisation-buying/` are under `apps/api/src/services/`,
  and `bid-alerts/*` is under `packages/persistence/src/repositories/`.

---

## 4. Flows

### V. Visitor browsing (signed out)

**Preconditions:** E-05 done. To get the five home states, change sale dates on test's shared
database. That affects everyone using test, so do V-01b–e in one booked slot. Allow up to 60 seconds
of ISR (`revalidate = 60` in `apps/web/src/app/(marketing)/(home)/page.tsx`) plus the public page
cache (`docs/runbooks/public-page-cache.md`).

**Home state rules:** `resolveHomeState` in `packages/domain/src/home-state.ts`, called from
`apps/web/src/components/sections/home/get-home-data.ts`; spec in `docs/design/bid-home-ux.md`
section 6.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| V-01a | Home, **live** | A sale is `active` (demo-full's online sale, or `E2E`). Hero shows Live now with up to 3 tabs; in-this-sale and coming-up sections; no empty sections. | `cover-visual.spec.ts` (opt-in, local); `marketing-catalog-visibility.spec.ts` (PR) checks no per-sale fetch | Cloud | P0 |
| V-01b | Home, **justEnded** | No active sale; a sale ended within 72 hours. Hero shows the result of the ended sale. | Gap (unit tests of `home-state.ts` only) | Owner (data change) | P1 |
| V-01c | Home, **upcoming** | No live sale and none ended in 72 hours; a scheduled sale within 60 days. Hero shows highlights from the next sale. | Gap | Owner | P1 |
| V-01d | Home, **recentResults** | Nothing scheduled within 60 days; a sale ended within 90 days. Top lots shown. | Gap | Owner | P2 |
| V-01e | Home, **betweenSeasons** | None of the above. Notable results show if there are at least 4 sold lots in 365 days; otherwise the band is hidden. | Gap | Owner | P2 |
| V-02 | Sales list and sale page | `/sales` tabs (live, upcoming, results); open `/sales/[slug]/[id]`; filters, quick look, Back/Forward. **Sealed prices are masked in list previews** (cutover G1, `apps/api/src/services/sale-list-read.service.ts`). | `quick-look-back.spec.ts`, `lot-card-clean-image.spec.ts` (PR, local); G1: gap | Cloud (+ manual G1 check) | P0 |
| V-03 | Lot page signed out | `/lot/[slug]/[id]`: images, estimate, live price leaves "Loading the latest bid", "Sign in to bid" or "Register to bid"; reserve and sealed values not exposed in HTML or in `/api/bff/lots/:id`. | `lot-page-signed-out.spec.ts` (PR; needs `DATABASE_URL`); `bid-blockers.spec.ts` (weekly; skips without a lot path) | Cloud | P0 |
| V-04 | Search | `/search` with a query and filters; drafts never appear. | `marketing-catalog-visibility.spec.ts` (PR) | Cloud | P1 |
| V-05 | Artists | `/artists`, its letter, decade, kind, nationality, living, historical and featured views, `/artist/[slug]` and `/artist/[slug]/[id]`. | `public-a11y.spec.ts` (nightly-test) loads them | Cloud | P1 |
| V-06 | Departments | Department links from home and the mega menu, including departments 13 and 14 (#1699). | Partial: `sell-funnel-smoke.spec.ts` (weekly) | Cloud | P2 |
| V-07 | Results | `/results` and the results tab show only sold, public lots. | `public-a11y.spec.ts` loads it | Cloud | P1 |
| V-08 | Marketing and legal pages | `/buy`, `/sell/*`, `/about`, `/faq`, `/contact`, `/terms`, `/privacy`, `/cookies`, `/legal`, `/shipping`, `/press`. Contact form sends a `bid-enquiry-received` email. | `marketing-pages-smoke.spec.ts` (weekly); public-a11y (nightly-test); enquiry: gap | Cloud (pages); Owner (enquiry) | P1 |
| V-09 | Time zone chip, theme, connectivity banner | First visit, change zone, dark mode, offline banner. | `time-chip.spec.ts`, `connectivity-banner-layout.spec.ts` (PR) | Cloud | P2 |
| V-10 | Crawl hygiene on test | `X-Robots-Tag: noindex`; `robots.txt`; `sitemap.xml` and the image sitemap answer. | `docs/runbooks/deploy-checklist.md` ("After test deploy"), manual | Cloud | P2 |

### I. Sign-up, sign-in, sign-out and account security

**Background.** Bid has no password form. Every entry redirects to the issuer
(`docs/runbooks/bid-hosted-login-inventory.md`). The client is `lax-bid-web`
(`packages/identity-contracts/src/clients.ts`). The session cookie is `__Host-lax-bid-session` in
production and `lax-bid-session` elsewhere (`apps/web/src/lib/bff/session-cookie.constants.ts`).
Where users land after sign-in is set in `apps/web/src/lib/auth/post-auth-destination.ts`.

**Timings** (`packages/auth/src/auth-timings.ts`):

| Item | Lifetime |
| --- | --- |
| Verification link | 24h |
| Reset link | 1h |
| Magic link | 15 min |
| Recent-password proof | 10 min |
| Session | 7 days |
| Refresh token | 30 days |

**Rate limits** (`packages/auth/src/contracts.ts`): sign-in is limited to 5 per 15 minutes per
email. Turnstile can challenge after repeated failures (`docs/runbooks/silent-sso-rollout.md`).
Use a fresh account for any failure test.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| I-01 | Sign-up (parity row 2) | `/register`, then hosted `/sign-up` (`prompt=create`, `client_id=lax-bid-web`). Create `+e2e-new1`; no password field on the Bid origin. Lands on `/register/verify-pending`. Email `verify-email` arrives. | Handoff: `auth-routing.spec.ts` (PR); completion: gap | Owner | P0 |
| I-02 | Email verification | Open the link from I-01. Issuer `/verify-email`, then BFF login, then `/onboarding/account` if the profile is incomplete. `welcome` email if enabled. | `apps/account/e2e/account-email-verification.spec.ts` `@journey` (link read from the email queue; verified, tampered link refused, welcome queued); units: `apps/auth/src/services/publish-user-email-verified.test.ts` | Owner | P0 |
| I-03 | Verify pending, resend (parity row 8) | Sign in as `unverified@` to reach hosted `/resend-verification`. Resend; the email arrives; the old link still works within 24h. | `bid-blockers.spec.ts` (weekly) reaches the page; resend: gap | Owner | P1 |
| I-04 | Sign-in (parity row 1) | `/login`, hosted `/login`, password, callback `/api/auth/callback/lax-bid-web`, then `/auth/post-login`, then `next`. Header shows signed in; `/api/auth/me` ok; cookie is host-only (no `Domain`). | `bid-sign-in-out.spec.ts` (weekly, `@journey`) | Cloud | P0 |
| I-05 | Sign-in, safe `next` | `/login?next=/watching` returns to `/watching`; `next=https://evil.example` is dropped. | `auth-routing.spec.ts` (PR) | Cloud | P0 |
| I-06 | Wrong password and lockout | 5 wrong passwords on a fresh account gives 429 `rate_limited` with `Retry-After`; no account enumeration in the copy. | Gap (middleware `apps/auth/src/middleware/auth-rate-limit.ts`) | Owner | P1 |
| I-07 | Sign-out (parity row 12) | Account menu → Sign out: POST `/api/auth/logout`, issuer `/oauth2/endsession`, back to `/`. Other tabs update. A GET to `/api/auth/logout` does not sign out. | `bid-sign-in-out.spec.ts` (weekly, `@journey`) and `apps/account/e2e/account-sign-out.spec.ts` (Account PR gate, `@journey`); "back to `/`" and "other tabs update" stay manual | Cloud | P0 |
| I-08 | Back-channel logout | Sign in to Bid and to LAX Account. Sign out "everywhere" from Account `/account/security`; the Bid tab is signed out on its next request. A replayed `logout_token` is rejected (400 `logout_token_replay`). | `scripts/ci/verify-backchannel-logout-live.mjs` (nightly-test, DB check); `apps/account/e2e/signed-in-devices.spec.ts` (local) | Owner | P1 |
| I-09 | Password reset (parity row 6) | `/forgot-password` is an HTTP redirect, not a streamed 200, to issuer recovery. Request for `+e2e-new1`; `reset-password` email; set a new password; old password refused; `password-changed` email. Unknown email: same response, no email. | `apps/account/e2e/account-password-reset.spec.ts` `@journey` (reset email, new password, old refused, unknown address same answer and no email; the `password-changed` email needs the worker and stays manual); integration `apps/auth/src/infrastructure/password-reset-social-only.integration.test.ts` covers the social-only case | Owner | P0 |
| I-10 | Magic link / activate (parity row 9) | Hosted magic link; `sign-in-link` email; link signs in within 15 minutes; expired link goes to `/auth/activate/expired`, then the issuer `/magic-link`. | Gap | Owner | P1 |
| I-11 | Two-step enrolment, client | Signed in as `+e2e-new1`, enable TOTP from settings (D1 decides whether that is Bid or Account `/account/security`). Scan; backup codes shown; `2fa-enabled` email. | `apps/account/e2e/account-two-step.spec.ts` (Account PR gate, `@journey`) covers set-up from Account with a real code; the `2fa-enabled` email stays manual | Owner | P0 |
| I-12 | Two-step challenge (parity row 7) | Sign out and in again: `/login/two-factor` redirects to issuer `/two-factor`; a wrong code is refused; the right code completes OIDC; backup code works once. | `apps/account/e2e/account-two-step.spec.ts` (`@journey`) covers the challenge, a wrong code and a backup code once | Owner (Cloud if E-07's secret is stored) | P0 |
| I-13 | **Staff forced two-step (D35)** | A staff account with no TOTP: sign-in goes to issuer `/two-factor/setup?required_by=staff`; cannot reach `/admin` until enrolled; `/two-factor/disable` returns 403 `TWO_FACTOR_REQUIRED_BY_POLICY`. Admin reset (`apps/api/src/routes/admin/two-factor-reset.routes.ts`) sends `2fa-reset-by-support`. | `staff-two-step-required.spec.ts` (written; the set-up redirect and no admin access; enrolment and the disable refusal stay manual); gate `apps/auth/src/infrastructure/two-factor-authorize-gate.middleware.ts` has unit tests | Owner | P0 |
| I-14 | Step-up, client (parity row 11) | A sensitive action more than 10 minutes after sign-in (e.g. email change, payout bank change) goes to `/api/auth/login?intent=reauth`, then `prompt=login` and the issuer's "Confirm it's you" page, then back to the action, which now succeeds. | `apps/account/e2e/account-email-change.spec.ts` `@journey` (email change after an older sign-in: Confirm it's you, then the action goes through); `account-onboarding-hosted.spec.ts` (weekly) starts reauth only | Owner | P0 |
| I-15 | Step-up, staff | A staff action behind `apps/api/src/middleware/require-recent-staff-auth.ts` (e.g. refund, staff role change) more than 15 minutes after sign-in asks to re-authenticate, then succeeds. | Unit only (`apps/api/src/routes/admin-step-up-gate.routes.test.ts`) | Owner | P0 |
| I-16 | Google sign-in (parity row 10) | Hosted "Continue with Google" with the owner's Google test account: a new account is created and lands in onboarding. Signing in to an existing password account with the same email does **not** link silently (`account_not_linked`). Staff cannot use Google (`staff_social_sign_in_not_allowed`). Apple button absent on test. | Gap (unit `packages/auth/src/social-sign-in.flow.test.ts`) | Owner | P1 (P0 if Google is on in production; Q4) |
| I-17 | Sell intent (parity row 4) | `/login?intent=sell` goes to hosted sign-up with a sign-in link; after sign-up, `entry_intent=sell` and you land on the sell path. | `sell-funnel-smoke.spec.ts` (weekly) handoff | Owner | P1 |
| I-18 | Sign-up with invite (parity row 3) | Accept an org invitation link while signed out, then sign up. The invite is carried through to onboarding and the membership exists. | `org-roles-owner.spec.ts` (PR; reads the invite from the DB) | Owner | P1 |
| I-19 | Account switch (parity row 5) | `/login?switch=1` gives `prompt=login` and a fresh session as another user; the issuer account chooser works. | `account-switching.spec.ts` (PR) covers org switching, not this | Owner | P1 |
| I-20 | Suspended account | `suspended@` lands on `/account-suspended`; `account-suspended` email when staff suspend someone. | Gap | Cloud (landing); Owner (email) | P1 |
| I-21 | Session expiry | Stale cookie: lot pages still render; `/login?session_expired` shows the right copy. | `lot-page-signed-out.spec.ts`, `auth-routing.spec.ts` (PR) | Cloud | P1 |
| I-22 | LAX Account links from Bid (D1) | From Bid settings and the account menu, each link to profile, email change, security, sessions, phone and deletion opens the matching `test-account.lax.bid` page signed in, with no second sign-in. Phone verification for telephone bidding (`apps/web/src/lib/telephone/telephone-participation-gate.tsx`) sends the user to Account and back. The Account pages themselves are section 4X. | Gap | Owner | P0 if D1 = A; if D1 = B, the agreed fallback copy shows instead |
| I-23 | One-time sign-out at cutover | Sign in before a deploy that changes the cookie scope, then confirm a clean single sign-out with no loop. Rehearses cutover risk "users signed out once". | Gap | Owner | P2 |

### X. LAX Account (`test-account.lax.bid`)

**Why it is P0 whatever D1 says.** 2FA, backup codes, step-up and magic link are served by the
sign-in service, which launches either way. The Account-only pages (devices, email change,
organisations card, download, delete) are P0 if D1 = A. If D1 = B, run them anyway on test and
record the result, because Bid links to them.

**Specs:** `apps/account/e2e/` (`account-auth-home` `@smoke`/`@journey`, `account-pages` `@smoke`,
`signed-in-devices` `@journey`). They run on the local stack today; section 6 explains what is
needed to point them at test. Use a fresh `+e2e-acct1` account (section 2.3) for anything that
changes the account.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| X-01 | Sign-up from Account | Signed out, open `test-account.lax.bid` → Sign in → "Create an account" on the hosted page → `+e2e-acct1`, synthetic name → `verify-email` arrives → open the link → lands on Account home showing the new name. No password field on the Account origin. | Gap; new spec `apps/account/e2e/account-sign-up.spec.ts` `@journey` (needs G-E) | Owner | P0 |
| X-02 | Sign-in with password | `check-client@` → Account home shows the person's name, the Bid card and the security summary; sign out returns to the signed-out page. | `account-sign-out.spec.ts` (`@journey`) covers the sign-out half | Cloud | P0 |
| X-03 | Sign-in by magic link | Hosted sign-in → the email-link option for `+e2e-acct1` → `sign-in-link` arrives → link opens Account signed in. Opening the same link again is refused. A link older than 15 minutes goes to the expired page. | Gap | Owner | P1 |
| X-04 | Passkeys | `PASSKEYS_ENABLED` is `false` at launch (cutover section 4). Expected: no passkey option on the hosted sign-in page or on `/account/security`. If the owner turns passkeys on before launch: add a passkey on `/account/security`, sign out, sign in with it, rename it, remove it; the last sign-in method cannot be removed. | Unit `packages/auth/src/passkey-ceremony.test.ts` | Owner | P1 (absence check); P0 if turned on for launch |
| X-05 | **2FA set-up and backup codes** | `+e2e-acct1` → `/account/security` → turn on two-step → hosted set-up → scan with a phone app → enter code → backup codes shown once; `2fa-enabled` arrives. Sign out, sign in: code page appears. Use **backup code 1** → signed in (R-AA1). Use backup code 1 again on a new sign-in → refused. Regenerate codes → `backup-codes-regenerated`; an old unused code is refused. Turn two-step off (asks to confirm it's you) → `2fa-disabled`. | Partial: `account-two-step.spec.ts` (`@journey`) covers set-up, the challenge and backup-code reuse; regenerating codes and turning two-step off stay manual (Owner) | Owner | P0 |
| X-06 | **Step-up** | Signed in to Account for more than 10 minutes, start email change or deletion → "Confirm it's you" on the hosted page → password (and code, for a 2FA account) → back on the same page, action allowed. A backup code also completes step-up (R-AA1). Cancelling step-up leaves nothing changed. | `apps/account/e2e/account-email-change.spec.ts` `@journey` (cancelling leaves nothing changed; the password confirms in the small window and the same change goes through; the backup-code and code-for-two-step halves stay manual); Bid: `account-onboarding-hosted.spec.ts` "hosted step-up reauth" `@journey` (start only) | Owner | P0 |
| X-07 | **Signed-in devices** | `check-devices@` signed in on two browsers → `/account/security` "Where you're signed in" lists both, current one marked. Sign out the other one → that browser, and its Bid tab, is signed out on its next request. "Sign out everywhere else" does the same for all others. | `signed-in-devices.spec.ts` `@journey` (local) | Cloud after G-B; Owner until then | P0 |
| X-08 | **Email change** | `+e2e-acct1` → `/account/email-change` → step-up → new address `+e2e-acct1b` → `change-email` arrives at the new address → confirm → `email-changed` arrives at the **old** address. Sign-in works with the new address only. Bid's header shows the new address. | `apps/account/e2e/account-email-change.spec.ts` `@journey` (both links, address switches after both, old address refused, new one signs in); the `email-changed` notice to the old address needs the worker and stays manual | Owner | P0 |
| X-09 | **Organisations and switching** | `estate-owner@` → Account home organisations card lists the estate organisation and its role → the link opens Bid with that organisation. In Bid switch Personal ↔ organisation (G-01) and back. Account itself never acts as the organisation (its organisation links go to Bid). | Bid: `account-switching.spec.ts` `@roles`; Account card: gap | Cloud (Bid part); Owner (card) | P0 if D3 = visible |
| X-10 | **Download my data** | `check-client@` → `/account/privacy` → Download → a file downloads. It holds that person's own profile, bids and invoices, and nothing about other people, no tokens and no internal ids beyond the person's own. | Gap | Owner | P1 |
| X-11 | **Delete account** | `+e2e-acct1b` → `/account/security/delete` → offered a data download first → step-up → confirm → `account-deletion-requested` arrives; every page shows "Your account will be deleted on <date>"; "Keep my account" cancels it. Request again and leave it: after the date, sign-in is refused (record only if the date is after the run). | Partial: `account-deletion.spec.ts` (`@journey`) covers the typed confirmation, the scheduled notice and "Cancel deletion"; the data download, step-up and email stay manual (Owner) | Owner | P0 |

### O. Onboarding, interests and identity checks (KYC)

**Preconditions:** E-02 flags. With `FULL_BUYER_ONBOARDING_ENABLED` and `KYC_ONBOARDING_ENABLED` off
(production when unset), only O-01, O-04, O-05 and O-06 apply. **Follow
`docs/runbooks/kyc-veriff-e2e-checklist.md`, sections 1–9,** for the full Veriff detail; this
table lists only its P0 and P1 parts.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| O-01 | Account onboarding | A new user is sent to `/onboarding/account`: name, country and terms; then lands on `next`. `onboarding-incomplete@` resumes. | `account-onboarding-hosted.spec.ts` (weekly) | Cloud (seeded); Owner (new user) | P0 |
| O-02 | Interests and recommendations | With full onboarding on: `/onboarding/interests` then `/onboarding/recommendations` (skipped when no active lot); watched picks appear in `/watching`; abandoning and signing in again resumes. | `identity-onboarding.spec.ts` (weekly "rollout" mode only) | Cloud | P1 (P0 if the flag is on at launch) |
| O-03 | Identity onboarding entry | `/onboarding/identity`, `/prepare`, `/verify` keep a safe `next`; Skip and Finish later return to `next`; KYC is not forced on every login. | `identity-onboarding.spec.ts` (weekly, rollout) | Cloud | P1 (P0 if on) |
| O-04 | Veriff happy path | `+e2e-new1` starts verification at `/verify-identity`; Veriff InContext opens; complete the Test flow; `?kyc=complete` shows submitted; the decision webhook moves it to In review, then Verified; `kyc-approved` email. | Gap (manual checklist section 1–2; unit `apps/api/src/routes/webhooks/veriff.test.ts`) | Owner | P0 |
| O-05 | Veriff resubmission and decline | Resubmission gives `kyc-resubmission-required` and an in-app notification, sent once even if the webhook is redelivered. Decline gives `kyc-declined`. A late decline never downgrades an approved user. | Integration `apps/api/src/services/kyc/kyc-notice-queue.integration.test.ts` | Owner | P1 |
| O-06 | Status states | `kyc-pending@` shows In review and cannot start a new session; `kyc-rejected@` sees the reason; an approved user gets 409 `kyc_already_approved`. | Gap | Cloud | P1 |
| O-07 | Watchlist screening (AML) | A possible-match webhook sets `aml_hold_status=hold` and creates an admin task and an `aml-compliance-review-notice` email; triage then decide (maker-checker); self-review refused. | Gap (checklist section 8) | Owner + staff | P1 |
| O-08 | Source of funds | Crossing `SOF_THRESHOLD_AMOUNT` blocks checkout with `source_of_funds_required`; buyer uploads at `/compliance/source-of-funds`; analyst triages, MLRO decides; checkout unblocks; `source-of-funds-*` emails. | `buyer-source-of-funds.spec.ts` (axe only); integration `drizzle-source-of-funds.repository` | Owner + staff | P1 |
| O-09 | Organisation onboarding | `/onboarding/organisation/step/{type,details,identity,documents,connect}`; resume; finish later; submit; staff approve (A-12); `legal-entity-approved-notice`. | `org-onboarding-wizard.spec.ts` (weekly; needs an entity id) | Owner | P1 |

### B. Registration and bidding

**Preconditions:** the `E2E` sale from A-01 is published and active. Three bidders are signed in on
separate browser profiles or devices: `user1@` (approved), `bidder@` and `check-client@`. A fourth,
`google-test@` or `kyc-pending@`, is used for the blocked cases.

**Code:**
- Bids: `apps/api/src/routes/bids.ts`, `apps/api/src/routes/lots/bidding.routes.ts` (absentee, auto-bid).
- Strategies: `packages/bidding-runtime/src/strategies/`.
- Gates: `packages/bidding-runtime/src/bid/*.gate.ts`.
- Live events: `apps/ws/src/services/redis-bridge.ts`. Rooms are `lot:{id}` and `user:{id}`; events
  are `bidUpdate`, `lotExtended`, `lotEnded` and `userNotification` (`viewer.outbid`), defined in
  `packages/validators/src/lot-live-events.ts`.
- Websocket ticket: `apps/web/src/app/api/auth/ws-ticket/route.ts`.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| B-01 | Register to bid | On a sale that requires registration: `POST /sales/:id/register` from the sale page; staff approve with a limit (A-07); `sale-registration-decision-notice` email; reject path also sends it. | Partial: `apps/web/e2e/sale-registration-approval.spec.ts` (weekly, `@journey`) covers the request through the BFF and staff approval; the buyer's "Register to bid" form, limits, reject path and email stay manual (Owner) | Owner | P0 |
| B-02 | Eligibility gates | With strict eligibility at its launch value: `unverified@` sees "Email verification required"; `kyc-pending@` sees "identity approval required" on online and hybrid lots; no enabled Bid, Review, Confirm or auto-bid control (desktop and mobile sticky bar); API returns `email_not_verified` or `kyc_required`. With strict eligibility off: the threshold rules in checklist section 4 apply. | `bid-flow.spec.ts` strict block (weekly; skips without lot paths) | Cloud (once lot paths are set) | P0 |
| B-03 | **Timed bid, English** | `user1@` on L1: Bid £x, confirm dialog, "bid placed at"; price updates in a **second browser** without reload (websocket `bidUpdate`); appears in `/bids`. | Partial: `bid-place-and-outbid.spec.ts` (weekly, `@journey`) covers the bidder's half through the UI; the live update without reload stays manual (Owner) | Owner (Cloud after gap G-A) | P0 |
| B-04 | Outbid | `bidder@` outbids `user1@` on L1: `user1@` sees the outbid state live (`viewer.outbid`), an in-app notification, and a `bid-outbid` email; can bid again. | Partial: `bid-place-and-outbid.spec.ts` (`@journey`) covers outbid after reload and bidding again; the live update, in-app notice and email stay manual (Owner) | Owner | P0 |
| B-05 | Maximum bid (proxy / auto-bid) | `user1@` sets a maximum on L5; `bidder@` bids below it, and `user1@` stays leading at the next increment; above it, `user1@` is outbid. Edit or cancel the maximum (`GET/PUT/DELETE /lots/:id/auto-bid`). | `apps/web/e2e/bid-maximum.spec.ts` `@journey` (set from the dialog, holds against a lower bid, loses to a higher one, read back and cancel); `bid-flow.spec.ts` "Set a maximum bid" (skips); unit `packages/bidding-runtime/src/bid/proxy-auto-bid.resolver.test.ts` | Owner | P0 |
| B-06 | Absentee bid before the sale opens | On a scheduled lot ("Leave a bid"): absentee recorded; at open it is replayed (`ABSENTEE_REPLAY_OWNER=api_rollback` at launch, so the api runs it) and the lot opens at the right price. | `apps/web/e2e/bid-absentee-maximum.spec.ts` `@journey` (the recording half: kept, no live bid, staff see it, another bidder cannot); the replay at open needs the worker and stays manual; `lot-card-clean-image.spec.ts` checks the button only; unit `apps/api/src/services/absentee-bid.service.test.ts` | Owner | P0 |
| B-07 | Reserve | L2: hammer below reserve leaves the lot unsold, and the page says "reserve not met" with no value shown. L3: reserve met is shown, and the lot sells. Reserve values never appear to non-staff in the page, the BFF or the websocket. | `apps/web/e2e/bid-reserve.spec.ts` `@journey` (the live half: "Reserve not yet met" then "Reserve met", the figure absent from the page and the lot read; the lot closing unsold or sold needs the worker and stays manual); unit `packages/domain/src/reserve.test.ts`, `apps/api/src/routes/public-lot-reserve.routes.test.ts` | Owner | P0 |
| B-08 | Anti-sniping extension | L4: a bid in the last 2 minutes extends the end by 30 seconds; every open browser shows the new end time live (`lotExtended`) without reload; the worker or api reschedules the close. | `apps/web/e2e/bid-anti-sniping.spec.ts` `@journey` (the close moves on by 30 seconds for each bid in the last two minutes and not for an early bid; the live update to other browsers and the rescheduled close stay manual); unit `packages/validators/src/bid-anti-sniping-policy.test.ts`, `apps/web/src/lib/realtime/lot-extension.test.ts` | Owner | P0 |
| B-09 | Lot close and result | At end: `lotEnded` live; winner gets `lot-won` (with a payment link); losers see "ended"; seller gets `lot-ended-seller`; result appears on `/results` and the sale page. | Integration `apps/worker/src/lifecycle/register-lot-lifecycle-worker.integration.test.ts`, `apps/api/src/repositories/drizzle-bid.find-eligible-for-lot-close.integration.test.ts` | Owner | P0 |
| B-10 | Buy now | L6: buy now, confirm, lot closes to the buyer immediately, invoice raised. | Unit only | Owner | P1 |
| B-11 | Sealed | L7: with the English-only lock on (default), the lot shows the unsupported-mode message and no bid control. In every case, the sealed price is hidden on the lot page, the sales list (G1), the BFF and the websocket for non-staff; staff see sealed bids only in admin. | Unit `apps/api/src/strategies/sealed-bid.strategy.test.ts`; G1 gap | Owner | P0 (masking); P2 (bidding, if the lock is lifted) |
| B-12 | Live and hybrid saleroom | Hybrid sale: `staff-clerk@` runs the clerk console (`/admin/saleroom/[saleId]`); an online bidder bids live and the clerk sees it; paddle and telephone bids; hammer; display screen `/display/[saleId]` follows. Reconnect after a network drop rehydrates. | `saleroom-clerk.spec.ts` (weekly, local; seeded hybrid) | Owner (two browsers) | P0 if any hybrid sale is planned in the first month after cutover, else P1 |
| B-13 | Telephone bidding | Request a telephone line (`/sales/:id/telephone-bookings`); `/bids/telephone/[id]`; staff approve; limit increase; cancel. Needs a verified mobile in LAX Account (D1). | Integration `apps/api/src/services/telephone-bid-booking.integration.test.ts` | Owner | P1 |
| B-14 | Bid as an organisation | `buyer-agent@` bids within the authorised limit (201) and over it (403 `over_limit`); restricted org is refused. | `org-roles-buyer-agent.spec.ts`, `org-roles-restricted.spec.ts` (PR, API-level) | Cloud | P1 |
| B-15 | Re-offer (offer after an unsold lot) | L9 unsold: staff raise a re-offer (`reoffer-seller-consent-request`); seller consents; buyer gets `reoffer-offer-made`; accepts at `/bids/offers/[reofferId]`; invoice raised. | Integration `apps/api/src/services/reoffer/reoffer.integration.test.ts` | Owner + staff | P1 |
| B-16 | Kill switch | `DISABLE_BIDDING=true` on test refuses bids with a clear message; turning it back off restores bidding. | Gap | Ops | P2 |
| B-17 | Bids export | `/bids/export` downloads a CSV of the user's bids. | Gap | Cloud | P2 |
| B-18 | **KYC threshold** | Strict eligibility at its launch value (Q1). If off: `kyc-pending@` bids below the threshold on L12 → accepted. Then a bid, or a maximum, that would take their total over the threshold (default £1,000) → refused with the identity-check prompt and a link to `/verify-identity`. If on: every bid is refused, as B-02. | Unit `packages/bidding-runtime/src/kyc/evaluate-kyc-threshold.test.ts`; see R-BJ7 | Owner | P0 |

### W. Watching, sale alerts and notifications

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| W-01 | Watch a lot, follow a sale or artist | Watch toggle on lot and sale; appears in `/watching`; unwatch. Signed out: goes to sign-in, then back. | `coming-up-card-link.spec.ts` (opt-in) | Cloud | P1 |
| W-02 | Watched-lot reminder | A lot ending soon that you watch sends `watched-lot-reminder` (worker `watched-lot-reminders`, every 5 minutes). | Integration `drizzle-watchlist-reminder.repository` | Owner | P1 |
| W-03 | Sale alerts sign-up | Signed out, subscribe to alerts; `alert-confirm` double opt-in; `/alerts/confirm`; `/alerts/stop` and `/unsubscribe`. Digest (`alert-digest`, 08:00 London) runs in `dry_run` on test. Record that `ALERTS_SEND_MODE=off` at launch means no digests go out in production. | Integration `bid-alerts/*` | Owner | P1 |
| W-04 | In-app notifications | `/notifications` shows outbid, won and KYC items; read and unread; real-time badge via `userNotification`. | `seller-connect.spec.ts` (inbox tabs) | Cloud | P1 |
| W-05 | Notification preferences | `/settings/notifications` turns off outbid email; next outbid sends no email but still shows in-app. | Integration `drizzle-notification-preference.account-zone` | Owner | P2 |

### P. Winning, invoices, payment, refunds and disputes

**Preconditions:** B-09 produced winners. Payment code: `apps/api/src/routes/payments.ts`,
`apps/api/src/routes/organisation-buying.ts`, webhooks in `apps/api/src/routes/webhooks/stripe.ts`.

**Rails** (`docs/runbooks/buyer-payment-flow.md`):

| Amount | Rail |
| --- | --- |
| ≤ £10k | card |
| ≤ £500k | `gb_bank_transfer` |
| ≥ £500k | manual review |
| > £999,999.99 | blocked |

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| P-01 | Invoice raised | After close: `bid-invoice-issued` / `payment-invoice` email; `/purchases` lists the lot as due; `/purchases/[lotId]/invoice` PDF shows hammer, premium (`docs/runbooks/buyer-premium-tiers.md`), VAT and total. | Integration `apps/api/src/services/buyer-premium-invoice.integration.test.ts`, `drizzle-bid-invoice.repository` | Owner | P0 |
| P-02 | **Card payment** | `/purchases/pay`, Pay, Stripe Checkout, card `4242…`; back with success; `payment_intent.succeeded` recorded; lot shows paid; `payment-receipt` email; the accounting record shows paid. Test runs Zoho Books or Xero per `docs/design/books-go-live-and-xero-removal.md`; record which. | `checkout-pay.spec.ts` (PR) stops at the Stripe hand-off; gap for completion | Owner (Cloud possible, section 6) | P0 |
| P-03 | 3-D Secure and decline | `4000 0025 0000 3155` completes 3-D Secure; `4000 0000 0000 9995` declines with `payment-failed-notice` and a retry; `?payment=cancelled` says "not charged". | `checkout-pay.spec.ts` covers the cancelled copy only | Owner | P0 |
| P-04 | Pay several | Two won lots paid in one checkout (pay-several group). | Integration `organisation-buying/pay-several`, `payment-group` | Owner | P1 |
| P-05 | Bank transfer | L8 over £10k: `gb_bank_transfer` instructions; fund in the Stripe dashboard; processing, then authorised and paid. | Gap | Owner | P1 |
| P-06 | Held winner | `held-buyer@` (won without KYC): Pay is blocked with the reason; after KYC approval it unblocks. AML hold gives `aml_hold`. | `checkout-pay.spec.ts` (PR) | Cloud | P0 |
| P-07 | Payment reminder and default | An unpaid invoice gets `payment-reminder` (worker `payment-reminders`, every 15 minutes, api-run at launch). Staff mark buyer default (`docs/runbooks/buyer-default-and-reoffer.md`) and `buyer-default-notice` is sent. | Integration `drizzle-buyer-default` | Owner | P1 |
| P-08 | **Refund** | Staff (finance) refund from `/admin/payments` with step-up (I-15); Stripe test refund succeeds; `payment-refund-notice` email; refund reconcile job marks it complete. | Integrations `single-invoice-refund-status`, `drizzle-payment-refund.repository` | Owner | P0 |
| P-09 | Dispute | L10 paid with `4000 0000 0000 0259`: the dispute webhook opens a case at `/admin/disputes`; staff submit evidence or accept; `dispute-opened-notice` and `dispute-closed-notice`. Also check the unmatched-dispute alert per cutover G2 / D2. | Integrations `disputes/dispute-case`, `admin-dispute-desk`; `admin-disputes-query.spec.ts` (UI) | Owner | P0 |
| P-10 | Webhook resilience | Resend the same Stripe event from the dashboard; no duplicate payment or email. | Integration `apps/api/src/test/webhook-duplicate-delivery/webhook-duplicate-delivery.integration.test.ts` | Owner | P1 |
| P-11 | Purchase problem | `/purchases/[lotId]/report-problem`; `bid-purchase-problem-received`; staff resolve at `/admin/purchase-problems`; `bid-purchase-problem-resolved`. | Integration `drizzle-purchase-problem-desk.repository` | Owner | P2 |
| P-12 | Purchases export | `/purchases/export` CSV. | Gap | Cloud | P2 |

### C. Collection and delivery

At launch, `COLLECTION_SELF_SERVE_ENABLED=false` and `DELIVERY_IN_PAYMENT_ENABLED=false` (cutover
section 4.2). Test the launch behaviour at P0/P1. Test the self-serve paths at P2, and only if the
flags are flipped on test.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| C-01 | Collection after payment (launch mode) | Paid lot: `/purchases/collect` shows the launch-mode copy (book through staff). Staff book a visit for the client (`/admin/collections`); `collection-booked` email; `calendar.ics` downloads. | `admin-collections-book-for-client.spec.ts` (weekly; DB) | Owner | P0 |
| C-02 | Collection day | Staff hand-over with ID check gives `collection-collected`; no-show gives `collection-missed`; rebook. | `admin-collections-desk.spec.ts` (weekly; DB) | Owner | P1 |
| C-03 | Reminders and storage | `collection-reminder`, `collection-collect-by`, storage terms and `collection-storage-charges`. | `admin-collections-storage.spec.ts`; integrations `drizzle-collection-*` | Owner | P2 |
| C-04 | Delivery quote | Buyer requests delivery; staff send a quote (`/admin/deliveries`); buyer accepts or withdraws; decline with a reason. | `admin-deliveries*.spec.ts` (PR and weekly; DB) | Owner | P1 |
| C-05 | Self-serve booking (flag on) | `/purchases/collect` slot picker; move; cancel. | `org-roles-collection.spec.ts` (weekly) | Owner | P2 |

### S. Selling, consignment and seller proceeds

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| S-01 | Submit a work | `+e2e-sell` (from I-17): `/selling/new` wizard (details, photos uploaded through media and ClamAV, submit); `/selling/consignments/[id]/sent`; staff see it in `/admin/submissions`. | `sell-funnel-smoke.spec.ts`, `submission-wizard-mobile.spec.ts` (weekly); `org-roles-consignor.spec.ts` (PR) | Owner (upload); Cloud (seeded) | P0 |
| S-02 | Staff decision | `/admin/submissions/[id]/decision`: request changes (`submission-changes-requested`), then the consignor edits and resubmits; approve (`submission-approved`); reject (`submission-rejected`). Messages thread works both ways. | `org-roles-consignor.spec.ts` (answers a request) | Owner + staff | P1 |
| S-03 | Consignment agreement | The consignor accepts or signs the agreement (`/selling/consignments/[id]/agreement`); staff see the signed agreement; `consignment-agreement-reminder` if unsigned. | Integrations `drizzle-consignment-agreement-*`, `record-signed-agreement` | Owner | P1 |
| S-04 | Converted to a lot | Staff convert the submission to a lot in the `E2E` sale (`submission-converted`); it sells in B-09; seller sees it in `/selling/consignments`. | Gap | Owner + staff | P1 |
| S-05 | Payout setup (Stripe Connect) | `/selling/payout-setup`: embedded Connect onboarding in test mode, using Stripe's test data for the individual and bank; status Ready. | `seller-connect.spec.ts` (weekly) checks page states only | Owner | P0 |
| S-06 | Seller proceeds and payout | After S-04's buyer pays: staff run settlement (`/admin/payouts/settlement`, with step-up); test transfer `tr_…`; `payout-initiated-notice`; `/selling/payouts/[payoutId]` statement; failure path gives `payout-transfer-failed-notice`. | Integrations `payout/*`, `drizzle-payout.*` | Owner + finance | P0 |
| S-07 | Unsold work | Unsold lot: seller chooses re-offer, return or re-consign ("sell another like this"). | `org-roles-sell-another-like-this.spec.ts` (PR); integration `drizzle-unsold-lot-choice.repository` | Cloud | P2 |
| S-08 | Delete a draft | Consignor deletes their own draft; the owner deletes a consignor's draft. | `org-roles-delete-draft.spec.ts` (PR; DB) | Cloud | P2 |

### G. Organisations and account switching

Decision D3: main shows the org module in production. Release hid it.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| G-01 | Switch account | Avatar menu and sidebar: Personal ↔ org; the choice survives navigation and reload; a second tab is told; `/switch-account/confirm`; leaving an org clears it. | `account-switching.spec.ts`, `org-roles-stability.spec.ts`, `org-roles-switch-repeat.spec.ts` (PR) | Cloud | P0 if D3 = visible |
| G-02 | Invite and roles | Owner invites by email (`invite` / `access-invite`); accept at `/organisations/invitations/accept/[token]`; change a role with Undo; remove a member (`organisation-membership-ended-notice`); transfer ownership. | `org-roles-owner.spec.ts`, `org-roles-admin.spec.ts` (PR) | Cloud (seeded) + Owner (email) | P1 |
| G-03 | Role permissions | Viewer is read-only; finance sees invoices and payouts but not bids or team; buyer agent bids within the limit; consignor sells. | `org-roles-*.spec.ts` (PR) | Cloud | P1 |
| G-04 | Organisation two-step policy | Owner turns on "require two-step" (`/organisation/security`); a member without TOTP is sent to `/two-factor/setup?required_by=org` on the next sign-in. | Gap | Owner | P1 |
| G-05 | Organisation payouts and documents | `/organisation/payouts`, `/organisation/documents`, statement download. | `org-roles-finance.spec.ts` (PR) | Cloud | P2 |
| G-06 | Access requests | Request access to an org (`access-requested-notice`); decide (`access-request-decided-notice`). | Integration `drizzle-access-request.repository` | Owner | P2 |

### A. Staff flows in Bid admin

**Preconditions:** E-07 TOTP enrolled. Use the role accounts in section 2.3. Staff never land in the
client area (`post-auth-destination.ts`).

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| A-01 | **Create and publish a sale** | `staff-auction-mgr@`: `/admin/sales/new` → setup → schedule (venue, time zone) → cover → publish. Private sale is not visible to the public; publishing makes it visible on `/sales` within cache time. | `admin-wizard-journeys.spec.ts` (weekly) entry only | Owner | P0 |
| A-02 | **Create lots** | `staff-catalogue@`: `/admin/lots/new` (catalogue, images through the media pipeline, estimate, reserve, auction type); attach to the sale; publish; images processed (`process-image`). Cataloguer cannot cancel or return-to-inventory. | `admin-catalog-lifecycle.spec.ts` (weekly), `catalogue-manager-catalog.spec.ts` (needs credentials) | Owner | P0 |
| A-03 | Edit after publish | Change an estimate on a published lot with no bids; it is refused once there are bids, where the rules say so. Withdraw a lot with the reason (`lot-voided-notice` to bidders). | Gap | Owner | P1 |
| A-04 | Sale operations | `/admin/sales/[id]/operations`: monitor live bidding, pause a lot, mark ended; emergency add lot. | Integration `apps/api/src/lib/emergency-lot-add.integration.test.ts` | Owner | P1 |
| A-05 | **Results** | After close: `/admin/sales/[id]/lots` shows hammer, buyer and status; results are public; Notable results on home update (#1700). | Gap | Owner | P0 |
| A-06 | **Payments desk** | `accountant@`: `/admin/payments`: find the P-02 payment; manual-review release for the ≥ £500k rail; refund (P-08). | `admin-a11y.spec.ts` (load only) | Owner | P0 |
| A-07 | Registrations and bidding limits | `/admin/sales/[id]/registrations`: approve, reject, set and change a limit (`bidding-limit-changed-notice`). | Gap | Owner | P0 (with B-01) |
| A-08 | Disputes desk | `/admin/disputes/[id]` for P-09. | `admin-disputes-query.spec.ts` (weekly, UI) | Owner | P0 (with P-09) |
| A-09 | KYC and compliance review | `staff-compliance@`: `/admin/compliance/aml`, `/admin/compliance/source-of-funds/[id]` maker-checker (O-07, O-08); `/admin/onboarding-issues` shows stale KYC. | `admin-rollout-a11y.spec.ts` (load only) | Owner | P1 |
| A-10 | **Staff roles and access** | `admin@`: `/admin/staff/[id]`: grant a role with an expiry (`staff-role-changed`); the user's access changes at next request; self-role-change refused (`docs/runbooks/staff-self-role-change.md`); expiry job sends `staff-role-expired`. Read-only has no bulk actions. | `admin-dashboard-roles.spec.ts` (PR) | Owner | P0 |
| A-11 | Impersonation | `/admin/impersonation`: start as a client (with reason), banner shown, actions audited, end; the client gets `admin-impersonation-notice`. | Gap | Owner | P1 |
| A-12 | Clients and legal entities | `/admin/clients/[id]` (suspend and restore, 2FA reset); `/admin/legal-entities/[id]` approve, request docs, reject. | `admin-users.spec.ts` (weekly) | Owner | P1 |
| A-13 | Payouts and settlement | `/admin/payouts`: run settlement, mark paid, retry, reverse (S-06). | Integrations `payout/*` | Owner | P0 (with S-06) |
| A-14 | Home page settings | `/admin/settings/home-page`: pin a live sale; the home hero follows (V-01a). | Gap | Owner | P2 |
| A-15 | Failed jobs and audit | `/admin/failed-jobs` is empty or every entry is explained at the end of the run; `/admin/audit` shows the run's staff actions. | Gap | Owner | P0 (exit criterion 4) |
| A-16 | Enquiries, inbox, event RSVPs, venues, categories, artists | Each list and detail page loads, and one edit saves. | `admin-catalog-smoke.spec.ts` (PR), `admin-a11y.spec.ts` | Cloud | P2 |
| A-17 | Xero / accounting connection | `/admin/integrations/xero` (or Books per the books plan) status healthy; the P-02 payment is posted. | Integrations `apps/worker/src/finance/accounting/*` | Owner | P1 |
| A-18 | **Staff 2FA policy switch** | `check-admin@` → `/admin/settings/security` shows the staff two-step policy at its launch value (on). Turning it off asks to confirm it's you and writes an `/admin/audit` entry; turn it back on. With it on, a staff account with no app enrolled is sent to set-up (I-13, R-AA3). `staff-readonly@` cannot open or change the page. | `apps/web/e2e/admin-staff-security-policy.spec.ts` `@roles` (written; signs in fresh for the step-up check; policy page, confirm, audit entry, restore, read-only staff refused; runs alone as `@staff-policy`) | Owner | P0 |
| A-19 | **Read-only staff** | `staff-readonly@`: every admin list and detail page loads; no create, edit, bulk, refund, payout, onboarding-link or role action is shown; opening a create page directly shows the no-permission page. | `admin-dashboard-roles.spec.ts` "admin dashboard read-only" `@roles` | Cloud | P0 |
| A-20 | **Finance actions** | `accountant@`: manual-review release, refund (P-08), dispute evidence (A-08), settlement run and mark paid (A-13). Each asks to confirm it's you when the sign-in is over 15 minutes old (I-15) and appears in `/admin/audit` with the actor. `staff-auction-mgr@` and `staff-support@` do not see these actions. | `admin-dashboard-roles.spec.ts` "admin dashboard finance" `@roles` (visibility); actions: gap | Cloud (visibility); Owner (actions) | P0 |

### T. ATG sync (test only; needs Q6)

**Preconditions:**
- `ATG_SYNC_ENABLED=true` on api **and** worker (`docs/integrations/atg.md`; test reads it from
  `vars.ATG_SYNC_ENABLED`, `.github/workflows/terraform-apply-test.yml`).
- A throwaway `Timed` sale with distribution "Private test".
- No ATG staging stack exists, so this talks to ATG's production GAP. Do not run it without your go.

| ID | Flow | Steps → expected | Coverage | Run by | P |
| --- | --- | --- | --- | --- | --- |
| T-01 | Push and link | Worker logs `atg-sync enabled`; the `atg-sync` heartbeat refreshes about every 2 minutes; push the sale; ATG auction and lot IDs match Toolbox; `/admin/sales/[id]/atg` shows status, settings and time zone. | Integration `apps/worker/src/integrations/atg/drizzle-atg-sync-store.integration.test.ts` | Owner (ATG Toolbox) | P1 (P0 if ATG sales run in the first week after cutover) |
| T-02 | Edit sync and guard | Edit a title: synced after one poll. ATG approves, then publish. Place a White Label bid. Editing the estimate now fails with "has bids on ATG". | Gap | Owner | P1 |
| T-03 | Close and settle | Close; results on the ATG tab; rehearse `docs/runbooks/atg-manual-settlement.md`. | Gap | Owner | P2 |
| T-04 | Flag off | With `ATG_SYNC_ENABLED=false`, the admin ATG page says sync is off and no calls appear in logs. This is the state for the cutover window (cutover W2). | Gap | Ops | P1 |

### M. Emails at each step

Each email is checked inside the flow that triggers it. This table is the roll-up so nothing is
missed. Templates are in `packages/email/src/templates/`. Sending goes through the outbox
(`packages/email/src/outbox-service.ts`) to the worker `email` queue, then Postmark. The issuer's
emails go through api `POST /internal/identity/emails`
(`apps/api/src/routes/internal-identity-email.routes.ts`).

For each email, check three things: it arrives once; links point at `test.lax.bid` /
`test-auth.lax.bid` / `test-account.lax.bid` (never `localhost` or production); and branding and
plain text render.

| Step | Template(s) | Flow | P |
| --- | --- | --- | --- |
| Sign-up / verify | `verify-email`, `welcome` | I-01, I-02 | P0 |
| Reset / magic link | `reset-password`, `password-changed`, `sign-in-link` | I-09, I-10 | P0 / P1 |
| Two-step | `2fa-enabled`, `2fa-disabled`, `2fa-reset-by-support`, `backup-codes-regenerated` | I-11, I-13 | P0 |
| New device | `new-device-login` (off on test unless `NEW_DEVICE_EMAIL_ENABLED`) | — | P2 |
| Account (D1) | `change-email`, `email-changed`, `account-deletion-requested` | I-22 | per D1 |
| KYC | `kyc-approved`, `kyc-declined`, `kyc-resubmission-required` | O-04, O-05 | P0 / P1 |
| Registration | `sale-registration-decision-notice`, `bidding-limit-changed-notice` | B-01, A-07 | P0 |
| Bidding | `bid-outbid`, `lot-won`, `lot-ended-seller`, `watched-lot-reminder`, `lot-voided-notice` | B-04, B-09, W-02, A-03 | P0 |
| Payment | `bid-invoice-issued` / `payment-invoice`, `payment-receipt`, `payment-failed-notice`, `payment-reminder`, `payment-refund-notice`, `dispute-opened-notice`, `dispute-closed-notice`, `buyer-default-notice` | P-01 … P-09 | P0 |
| Collection | `collection-booked`, `collection-reminder`, `collection-collected`, `collection-missed` | C-01, C-02 | P0 / P1 |
| Selling | `submission-*`, `consignment-agreement-reminder`, `payout-initiated-notice`, `payout-transfer-failed-notice` | S-01 … S-06 | P0 / P1 |
| Organisation | `invite`, `access-invite`, `organisation-membership-ended-notice`, `legal-entity-*-notice` | G-02, O-09 | P1 |
| Staff | `staff-role-changed`, `staff-role-expired`, `admin-impersonation-notice` | A-10, A-11 | P0 / P1 |
| Alerts | `alert-confirm`, `alert-digest` (dry run) | W-03 | P1 |
| Unsubscribe | the `/email/unsubscribe` link in any marketing or alert email works | W-03 | P1 |

### R. Audit regression flows (all P0 for this gate)

One flow for every P0 and P1 finding in the three pre-launch audits (branches
`review-notes-audit-auth-account`, `review-notes-audit-bid-journey` and
`review-notes-audit-payments-staff`, file `audit.md`). Each runs **after its fix is merged into
the candidate SHA**. A row passes only when both its automated test and its check on test pass.
The rows say what must be true, not how to break it: the detail stays in the audits and the fix
PRs' tests. Do not hand-craft malformed requests against test; where a check needs that, it is
automated only.

"Int" means a Vitest unit or integration test that the fix PR must add (the audits name the
gap); it runs in the normal CI test suite. "New spec" is a Playwright spec to write, with its tier
tag.

**Sign-in and LAX Account audit (`AA`)**

| ID | Finding | Check on test → expected | Automated | Run by |
| --- | --- | --- | --- | --- |
| R-AA1 | P0-1 backup codes fail | X-05 and X-06 with backup codes → first use of a code signs in or completes step-up; a second use of the same code is refused. | Int: backup code verified through the encrypted adapter, first use passes, second fails. Spec `apps/account/e2e/account-two-step.spec.ts` `@journey`; the backup-code half of step-up (X-06) stays manual | Owner |
| R-AA2 | P0-2 one shared rate-limit bucket | During B-03, two bidders on different networks (laptop on office Wi-Fi, phone on mobile data) each place 3 bids in a minute → all accepted. Ops then lists test Redis keys for the `/bids` limit → one key per bidder address, none for the web server's own address. | Int: two visitors' BFF requests get different limiter keys (`apps/web` BFF route and `apps/api` rate limit) | Owner + Ops |
| R-AA3 | P0-3 staff/org 2FA policy skipped on first sign-in | Leave `staff-compliance@` without an authenticator until this check. In a fresh private window open `test.lax.bid/admin` → hosted sign-in → password → **sent to two-step set-up**; no admin page loads until enrolled. Repeat from the Bid "Sign in" button and from `test-shop-admin.lax.bid`. Repeat for an organisation member with G-04's policy on (`viewer@`) → set-up required. | Int: resumed authorize for a policy-required, unenrolled person issues no code. Spec written: `apps/web/e2e/staff-two-step-required.spec.ts` `@journey` (local stack; uses the seeded `staff-auction-mgr@` account, which has no authenticator, and restores the policy) | Owner |
| R-AA4 | P1-1 open redirect in `next` | None by hand. I-05 still passes. | Int: `apps/web/src/lib/auth/safe-next-path.test.ts` with the control-character cases from the fix PR; `apps/web/e2e/auth-routing.spec.ts` `@smoke` signs in as the seeded client, opens `/auth/post-login?next=…` with three control-character values and checks the person lands on the default page (My bids), plus a valid `next` that is followed as the control (written; the hosted sign-in address never carries `next`, so the check sits at the post-login destination) | Cloud |
| R-AA5 | P1-2 silent sign-in skips the 2FA gate | None by hand. R-AA3 still passes. | Int in `apps/auth`: a silent request for a policy-required, unenrolled person answers `interaction_required` | CI |
| R-AA6 | P1-3 legacy phone endpoints | Ops: the two legacy phone-number endpoints on `test-auth.lax.bid` answer 404. Account's phone change (I-22) still asks to confirm it's you. | Int: both paths return 404 | Ops |
| R-AA7 | P1-4 auth proxy setting unchecked | Ops: `AUTH_TRUSTED_PROXY_CIDRS` is set on test and in the production app spec (names only; never copy values into the run log). | Int: auth start-up in production mode fails when it is empty or the hop count is invalid | Ops |
| R-AA8 | P1-5 API client-IP settings missing from cutover doc | Ops: `API_SSR_CLIENT_IP_TOKEN` (same on api and web), `API_TRUSTED_PROXY_CIDRS` and `API_TRUSTED_CLOUDFLARE_PROXY_CIDRS` are set on test, listed in cutover section 4.1 and present in the production spec. R-AA2 passes. | Covered by R-AA2's test | Ops |

**Bid journey audit (`BJ`)**

| ID | Finding | Check on test → expected | Automated | Run by |
| --- | --- | --- | --- | --- |
| R-BJ1 | P0-1 proxy maximum in live updates | L5: `user1@` sets a maximum; `bidder@` bids below it. A third, signed-out browser on the lot has dev tools open on the websocket frames → each `bidUpdate` holds the amount, time and bid source only: **no maximum, no person, organisation, clerk or telephone ids**. | Int: the encoded `bid_placed` payload has no maximum or ids. Spec written: `apps/web/e2e/bid-live-two-bidders.spec.ts` `@journey` asserts the same on the frames (needs the realtime server; weekly stack) | Owner |
| R-BJ2 | P0-2 proxy maximum in the bid response | Same step: in `bidder@`'s dev tools Network tab, the response to their bid shows only their own bid and the new price; the same for setting a maximum. No other bidder's maximum or ids. | Int: response shape when a proxy counter-bids, for the bid and auto-bid endpoints, including a replay | Owner |
| R-BJ3 | P1-1 equal plain bid beats earlier maximum | L14: `user1@` sets a maximum M; `bidder@` places a plain bid of exactly M → `user1@` leads at M; `bidder@` is told they were outbid (manual; the spec checks the lead only). | Int (resolver); `bid-live-two-bidders.spec.ts` (written; runs since #1718 merged) | Owner |
| R-BJ4 | P1-2 maximum never lifts price to reserve | L3: the only bidder sets a maximum above the reserve → price rises to the reserve and the page says reserve met; at close the lot sells at the reserve. | Int (both cases in the audit) | Owner |
| R-BJ5 | P1-3 wrong time for "earlier maximum wins" | L14 after R-BJ3: `bidder@` sets maximum N; later `user1@` raises theirs to N → `bidder@` stays leading (their N was set first). | Int (tie-break on when the maximum was set); `bid-live-two-bidders.spec.ts` (written; `fixme` until #1718 merges) | Owner |
| R-BJ6 | P1-4 suspended users keep bidding | `collector@` sets a maximum on L1 and an absentee bid on a scheduled lot. `check-admin@` suspends `collector@` (A-12) → the maximum stops answering other bids, the absentee bid is void and never placed. Restore `collector@` afterwards. | Int: suspended account refused on every bid channel; suspension clears maximums and absentee bids | Owner + staff |
| R-BJ7 | P1-5 KYC threshold ignores the bid amount | B-18. | Int: gate tests existing plus new amount, and counts open maximums | Owner |
| R-BJ8 | P1-6 ending a saleroom sale skips settlement | Seeded hybrid sale: `staff-auction-mgr@` tries to end the sale while a lot is live with bids → either refused with a reason, or the lot settles normally (sold to the top bidder, won and lost notices, invoice). Never "no sale" with a winning bid. | Int on the sale status change | Owner + staff |
| R-BJ9 | P1-7 second payment lost | `bidder@` opens a card checkout for one L13 lot in one tab and "Pay several" for both in another, and pays both with `4242…` → the invoice is paid once; the extra payment shows to staff as unapplied money in `/admin/payments`; `accountant@` refunds it. | Int: two concurrent succeeded events, the second becomes unapplied money | Owner + finance |
| R-BJ10 | P1-8 held invoice still payable | A buyer opens card checkout and stops. The buyer is put on AML hold through O-07. Back on the open Stripe page → payment cannot complete, or if it does, the money is held and listed as unapplied, not captured; no collection is offered. Repeat with buyer cancel instead of the hold. | Int: hold expires every open session; succeeded handler does not capture a held row | Owner + compliance |
| R-BJ11 | P1-9 sale with a void lot never ends | In the `E2E` sale, withdraw one lot (A-03) → once the last lot closes, the sale shows ended, its results page appears, and sale-end jobs run. | Int (`sale-lifecycle.service`: void counts as finished) | Owner |

**Payments and staff audit (`PS`)**

| ID | Finding | Check on test → expected | Automated | Run by |
| --- | --- | --- | --- | --- |
| R-PS1 | P0-1 seller organisation can mark paid or refund | `estate-owner@`, acting for the estate, opens L11's unpaid buyer invoice → no mark-paid or refund action (by hand; the product has no seller-side invoice page to script, so the spec's check is the server refusal). After the next settlement run (A-13) L11 has no payout line while unpaid. | Int: non-staff seller owner gets 403 on capture and refund. Spec written: `apps/web/e2e/org-roles-seller-money-guard.spec.ts` `@roles`; marked `fixme` until #1720 merges | Owner + finance |
| R-PS2 | P1-1 any staff role can create a payout onboarding link | `staff-readonly@` and `staff-clerk@` on a seller's legal entity page → no onboarding-link action. `accountant@` → action asks to confirm it's you and is in `/admin/audit` with the actor. | Int on the route guard; extend `admin-dashboard-roles.spec.ts` `@roles` | Owner |
| R-PS3 | P1-2 unallocated dispute sends no alert | L13 paid together with the dispute card `4000 0000 0000 0259` → staff ops receive a dispute email with the due date and a link; `/admin/disputes` lists it; the next settlement run holds both sellers' lines until it is allocated. Covers cutover G2/D2. | Int: unallocated dispute sends the email and holds settlement | Owner + finance |
| R-PS4 | P1-3 client services can weaken LAX Admin staff | `staff-support@` opens the seeded LAX Admin staff account used by `apps/shop-admin/e2e/staff-roles.spec.ts` → 2FA reset and sign-in email change are refused with a reason. `check-admin@` sees both actions (do not complete them). | Int on both services and the identity reset | Owner |
| R-PS5 | P1-4 (LAX) dispute block lost on delivery | `test-shop.lax.bid`: buy a seeded print with the dispute card; in shop admin record possession → the payout line stays blocked for the dispute until it closes. | Int (`apps/shop-api`): dispute, then possession, payout still blocked | Owner (shop finance) |
| R-PS6 | P1-5 (LAX) retry refund stuck pending | Buy with Stripe's refund-fails test card `4000 0000 0000 5126`; refund in shop admin; it fails → Retry either resubmits and succeeds, or is refused and points to "Refund outside LAX". Never pending with no way out. | Int for the chosen path | Owner (shop finance) |
| R-PS7 | P1-6 (LAX) catalogue editor changes payout destination | A catalogue-only shop admin re-links a seeded artist's sign-in → asks to confirm it's you, and the artist's payouts are held until finance approves; the previous account holder is notified. | Int on the re-link route | Owner |
| R-PS8 | P1-7 (LAX) payouts without deductions | Owner decision recorded in `docs/design/books-go-live-and-xero-removal.md`. If `SHOP_CONNECT_TRANSFERS_ENABLED` is on at launch, a test sale's payout line shows the agreed deductions; if off, Ops confirms it is off in production. | Int for the deduction maths, once decided | Owner + Ops |

---

## 5. Runnable checklist and time

Times are hands-on and assume the data in section 2 is ready. "Owner" rows need the owner's
browser. Some rows can be split with a second tester who holds the staff accounts.

### P0: must pass twice in a row (about 8 hours of hands-on time per run, plus 1–2 hours automated)

Run in this order. The sale timeline drives it. Run 2 repeats every step on a new `E2E` sale and
new `+e2e` accounts.

1. **Readiness** E-01 … E-08 (about 1 hour, done the day before).
2. **Automated block (cloud, about 1–2 hours; section 6):**
   - V-01a, V-02 (except G1), V-03
   - I-04, I-05, I-07
   - O-01 (seeded)
   - B-02, X-02, A-19, A-20 (visibility)
   - P-06
   - G-01
   - CI evidence on the candidate SHA for every "Int" test in section 4R
3. **Staff setup (about 1 hour):** A-01, A-02, A-07, A-10, A-18, A-20, I-13, I-15, R-AA3, R-PS2,
   R-PS4. The `E2E` sale is
   published with lots closing from T+90 minutes.
4. **Identity and LAX Account (about 2 hours):** I-01, I-02, I-09, I-11, I-12, I-14, I-22, O-04;
   X-01, X-05 to X-09, X-11; R-AA1, R-AA6 to R-AA8.
5. **Bidding (about 1.5 hours, two browsers, timed to the lot closes):**
   - B-01, B-03, B-04, B-05, B-06, B-07, B-08, B-11 (masking), B-18, B-09
   - R-AA2, R-BJ1 to R-BJ7, R-BJ11; R-BJ8 on the hybrid sale
   - B-12 if any hybrid sale is planned
   - V-02 G1 check
6. **Money and after-sale (about 1.5 hours):**
   - P-01, P-02, P-03, P-08, P-09
   - A-05, A-06, A-08
   - C-01
   - S-01, S-05, S-06, A-13
   - R-BJ9, R-BJ10, R-PS1, R-PS3
   - R-PS5 to R-PS8 on the shop (about 45 minutes, shop finance tester)
7. **Close-out (about 15 minutes):** A-15; the email roll-up (M) for P0 rows; Sentry and queue
   compare with E-08.

### P1: must pass once; a flow that cannot run needs the owner's written reason (about 6 hours)

- **Visitor:** V-01b, V-01c, V-04, V-05, V-07, V-08
- **Identity and Account:** I-03, I-06, I-08, I-10, I-16 to I-21, X-03, X-04, X-10
- **Onboarding and KYC:** O-02, O-03, O-05 to O-09
- **Bidding:** B-10, B-13, B-14, B-15
- **Watching and notifications:** W-01 to W-04
- **Payments:** P-04, P-05, P-07, P-10
- **Collection and delivery:** C-02, C-04
- **Selling:** S-02, S-03, S-04
- **Organisations:** G-02, G-03, G-04
- **Staff:** A-03, A-04, A-09, A-11, A-12, A-17
- **ATG:** T-01, T-02, T-04

ATG rows run only if Q6 is yes.

### P2: after the cutover is fine (about 3 hours)

- **Visitor:** V-01d, V-01e, V-06, V-09, V-10
- **Identity:** I-23
- **Bidding:** B-11 (bidding), B-16, B-17
- **Watching:** W-05
- **Payments:** P-11, P-12
- **Collection and delivery:** C-03, C-05
- **Selling:** S-07, S-08
- **Organisations:** G-05, G-06
- **Staff:** A-14, A-16
- **ATG:** T-03

### Totals

| Block | Time |
| --- | --- |
| Preparation (E rows, accounts, inbox, TOTP, seed) | about 0.5 day |
| P0 | about 8 hours hands-on + 1–2 hours automated, **twice** |
| P1 | about 6 hours |
| P2 | about 3 hours |
| Re-runs after a fix | about 1–2 hours each, depending on scope |

That is more than the "1–2 days" the cutover plan allows for this gate (section 9, "Must wait"
item 2). Plan for about 3 working days, or 4 with one round of fixes; the cutover plan should be
updated to match.

---

## 6. What a cloud job can run headless, and what needs the owner

### 6.1 Can run headless against test today, or with small changes

**Already runs on test:**
- `scripts/ci/verify-bid-web-bff-roundtrip.mjs` and the other identity probes
  (`.github/workflows/identity-staging-acceptance.yml`, nightly plus `workflow_call`).
- `apps/web/e2e/public-a11y.spec.ts` (`.github/workflows/public-a11y-nightly.yml`).
- `scripts/ci/staging-deploy-smoke.mjs` (in `.github/workflows/app-deploy-test.yml`).

Dispatch them on the candidate SHA as part of step 2.

**The Playwright suite against `PLAYWRIGHT_BASE_URL=https://test.lax.bid`** with
`PLAYWRIGHT_E2E=1` and the check accounts (`apps/web/e2e/README.md`, "Check accounts"). These
specs need no database access and no dev-only fixtures:
- `auth-routing`, `marketing-header-auth`, `lot-card-clean-image` (partly), `quick-look-back`
- `marketing-catalog-visibility`, `marketing-pages-smoke`, `time-chip`, `sell-funnel-smoke`
- `checkout-pay` (needs `held-buyer@`-style fixtures)
- `account-switching`, `buyer-hydration`, `identity-onboarding` (when the flags are on)

Four things are needed first:
1. **Rate-limit flush.** Every interactive `login()` in `apps/web/e2e/helpers/auth.ts` calls
   `scripts/ci/flush-auth-rate-limits.mjs` against `REDIS_URL`. It throws if Redis is unreachable.
   A remote run needs a throwaway local Redis (the flush is then harmless) or a small code change to
   skip it when the base URL is remote. **Gap G-B.**
2. **Credentials.** The `SEED_ACCOUNT_PASSWORD` secret mapped into the `PLAYWRIGHT_*_PASSWORD`
   variables.
3. **Staff sessions.** Staff accounts need TOTP on test (E-07). Either store the TOTP secret of one
   dedicated staff check account as a secret and generate codes in `auth.setup.ts`, or leave staff
   rows manual. **Gap G-C.**
4. **Network.** The cloud job's network policy must allow `test.lax.bid`, `test-auth.lax.bid` and
   `test-api.lax.bid` (Q8). Turnstile on the auth host may challenge automated sign-ins after
   failures (Q9).

**Specs that cannot run against test as they stand:**
- They need `DATABASE_URL` or dev-seed fixture IDs: `admin-deliveries*`, `admin-collections*`,
  `org-roles-owner` (reads `email_outbox`), `org-roles-delete-draft`, `lot-page-signed-out`
  (copies a sale), and the org-journey specs (fixture IDs from
  `packages/db/src/seed/dev/organisation-journey-ids.ts`).
- A cloud job should not hold the test owner database address.
- They also change shared data with `retries: 0`.

Their PR and weekly results on the candidate SHA (local stack) are the evidence for those rows.

**Possible with new work** (proposed; not built by this PR):
- **G-A, a UI bidding journey.** Two browser contexts on a fixture lot:
  - bid, then outbid;
  - assert the second context updates through the websocket without reload;
  - maximum bid;
  - extension.
  This needs a lot that a staff API call can create, or `PLAYWRIGHT_LIVE_LOT_PATH` pointing at the
  `E2E` sale. It closes the largest gap (B-03 to B-08).
- **G-D, Stripe test-card checkout to completion.** Stripe-hosted Checkout can be driven headless
  in test mode. The shop suite already does this on test (`apps/shop/e2e/buyer-flow.spec.ts`,
  `.github/workflows/shop-staging-acceptance.yml`). Reuse that approach for P-02.
- **G-E, emails without database access.** Read verification and reset links through the Postmark
  API for the test server (a read-only token) instead of `email_outbox`. That would let I-01,
  I-02 and I-09 run headless (Q10).

### 6.2 Needs the owner's browser, device or accounts

| What | Why |
| --- | --- |
| TOTP enrolment and challenges (I-11 … I-13, G-04) | Phone authenticator, unless G-C is built |
| Google sign-in (I-16) | Real Google account; Google blocks automated sign-in |
| Veriff (O-04, O-05) | Veriff Test flow in the browser, camera or upload; decision through Veriff |
| Stripe Connect onboarding (S-05) | Embedded onboarding with test data; can be automated later, but it is fragile |
| Reading real inboxes (all M rows not covered by G-E) | Plus-addressed owner inbox |
| Two or more live browsers (B-03 … B-09, B-12) | Live websocket behaviour and clerk console, until G-A |
| ATG Toolbox and White Label (T rows) | External portal and credentials |
| Home state changes (V-01b … e), flag changes (E-02), `DISABLE_BIDDING` (B-16) | Change shared test data or infrastructure |
| Stripe dashboard actions (P-05 funding, P-10 resend, E-03) | Stripe account access |

### 6.3 Automation map

**Automated rows (Run by = Cloud) and their specs.** Run with `--grep` on the tag, never a file
list. Specs under `apps/web/e2e/` unless shown.

| Rows | Spec | Tier tag |
| --- | --- | --- |
| V-01a | `marketing-catalog-visibility` (`cover-visual` is opt-in, not gating) | `@smoke` |
| V-02 | `quick-look-back`, `lot-card-clean-image` | `@smoke` |
| V-03, I-21 | `lot-page-signed-out`; `bid-blockers` | `@smoke`; `@journey` |
| V-04 | `marketing-catalog-visibility` | `@smoke` |
| V-05, V-07, V-08 | `public-a11y`; `marketing-pages-smoke` | `@a11y` |
| V-06, I-17 | `sell-funnel-smoke` | `@journey` |
| V-09 | `time-chip`, `connectivity-banner-layout` | `@smoke` |
| I-04, I-05, I-21 | `auth-routing` (and `scripts/ci/verify-bid-web-bff-roundtrip.mjs`) | `@smoke` |
| I-07 | `marketing-header-auth` | `@journey` |
| O-01 | `account-onboarding-hosted` | `@journey` |
| O-02, O-03 | `identity-onboarding` | `@journey` |
| B-02 | `bid-flow` (needs the lot paths set) | `@journey` |
| B-14, G-01 to G-03, G-05, S-07, S-08 | `org-roles-*`, `account-switching` | `@roles` |
| W-04 | `seller-connect` | `@journey` |
| P-06 | `checkout-pay` | `@roles` |
| A-16 | `admin-catalog-smoke`; `admin-a11y` | `@smoke`; `@a11y` |
| A-19, A-20 | `admin-dashboard-roles` | `@roles` |
| X-02 | `apps/account/e2e/account-auth-home` | `@smoke` |
| I-04, I-07 | `bid-sign-in-out` | `@journey` |
| I-07, X-02 | `apps/account/e2e/account-sign-out` | `@journey` |
| I-11, I-12, X-05, R-AA1 | `apps/account/e2e/account-two-step` | `@journey` |
| X-11 | `apps/account/e2e/account-deletion` | `@journey` |
| B-03, B-04 | `bid-place-and-outbid` | `@journey` |
| B-01, A-07 | `sale-registration-approval` | `@journey` |
| X-07 | `apps/account/e2e/signed-in-devices` | `@journey` |

Rows marked Cloud with no spec today (O-06, B-17, P-12, V-10, W-01) are **manual** until a spec
exists; W-01's `coming-up-card-link` is `@optin` and does not count.

**New specs to write** (separate PRs; each is manual until merged):

| New spec | Rows | Tier tag |
| --- | --- | --- |
| `apps/web/e2e/bid-live-two-bidders.spec.ts` (G-A) **written**: live price update, frame and response leak checks (R-BJ1, R-BJ2), equal bid (R-BJ3, runs since #1718 merged), tie-break (R-BJ5, `fixme` until #1718 merges); B-03 to B-08 through the UI stay manual | `@journey` |
| `apps/web/e2e/staff-two-step-required.spec.ts` **written** (signs in fresh; runs alone as `@staff-policy`) | I-13, R-AA3 | `@journey` |
| `apps/web/e2e/admin-staff-security-policy.spec.ts` **written** (runs alone as `@staff-policy`) | A-18 | `@roles` |
| `apps/web/e2e/org-roles-seller-money-guard.spec.ts` **written** (`fixme` until #1720 merges) | R-PS1 | `@roles` |
| `apps/account/e2e/account-two-step.spec.ts` **written** (X-05 partial) | I-11, I-12, X-05, R-AA1 | `@journey` |
| `apps/account/e2e/account-sign-up.spec.ts` (needs G-E) | X-01 | `@journey` |
| Stripe checkout to completion (G-D) | P-02, P-03 | `@journey` |

Every new spec must pass `pnpm lint:e2e-tags` and `pnpm lint:e2e-portfolio`, and must sign out
what it signs in (`apps/web/e2e/README.md`).

---

## 7. Gaps found, ranked

| # | Gap | Effect on this plan | Suggested fix (separate PRs, after approval) |
| --- | --- | --- | --- |
| 1 | No browser test places a bid in any CI run (`bid-flow.spec.ts` skips without `PLAYWRIGHT_LIVE_LOT_PATH`) | B-03 to B-09 are manual | G-A, plus set the lot paths in `e2e-stabilization.yml` against a seeded active lot |
| 2 | No end-to-end test of websocket updates, outbid, extension, reserve or sealed masking | Same | G-A; add an assertion that sealed and reserve values are absent in BFF and socket payloads |
| 3 | Bid never completes TOTP, verification or reset in a browser | I-02, I-09, I-12 manual | G-C, G-E; run `apps/shop/e2e/hosted-auth-two-factor.spec.ts` in a workflow (none runs it today) |
| 4 | No Bid payment completes in a test; refunds and disputes UI-only | P-02, P-08, P-09 manual | G-D |
| 5 | Worker never started in browser CI | Close, reminders and emails only proven on test | Add the worker to `e2e-stabilization.yml` |
| 6 | Signed-in specs cannot run remotely (Redis flush, DB access) | Most specs only give local evidence | G-B; mark DB-free specs with a tag for remote runs |
| 7 | No ATG staging endpoint | T rows touch ATG production | Ask ATG for `st-gaplive-eu` access (`docs/integrations/atg.md`) |
| 8 | No mail sink on test; real recipients | Testers must use owner inboxes | Optional recipient allow-list on test (`docs/runbooks/auth-go-live-rollout.md` notes the risk) |
| 9 | Lighthouse covers 5 URLs, not the 5 home states (`lighthouserc.json`; `bid-home-ux.md` H14) | V-01 performance unproven | Out of scope here; note for the home spec |
| 10 | Wrong host names in `kyc-veriff-e2e-checklist.md` and `06-deployment.md` | Could mislead E-04 | Docs fix |

---

## 8. Run log template

Keep one copy per run as `docs/pr-evidence/bid-e2e-<date>-run<1|2>/README.md`. No real personal
data, no passwords, codes, tokens or secret values in the log or its screenshots.

```
Candidate SHA:           (all components; readiness release=…)
Flags:                   STRICT_BID_ELIGIBILITY_ENABLED=… KYC_ONBOARDING_ENABLED=… FULL_BUYER_ONBOARDING_ENABLED=…
                         ALERTS_SEND_MODE=… ATG_SYNC_ENABLED=… NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS=…
D1 / D3 assumed:         …
Testers:                 …
Start / end (UTC):       …
Run:                     1 or 2 (same SHA as the other run)
Baselines (E-08):        Sentry … failed jobs … Postmark …

| ID | Result (pass/fail/not run) | Evidence | Notes / issue |
|----|----------------------------|----------|---------------|
```

When every P0 row has passed on both runs and no P0 or P1 is open, tick "Credentialed completion" in
`docs/runbooks/bid-hosted-login-parity-audit.md` for each of its 12 rows:

| Parity row | Flows that cover it |
| --- | --- |
| Sign-in | I-04 |
| Sign-up | I-01, I-02 |
| Invite | I-18 |
| Sell intent | I-17 |
| Account switch | I-19 |
| Password reset | I-09 |
| 2FA | I-12 |
| Verify pending | I-03 |
| Magic link | I-10 |
| Google / Apple | I-16 |
| Step-up | I-14 |
| Logout | I-07, I-08 |

The owner then signs the parity file (name and date) and marks cutover step P5 done.

---

## 9. Open questions

| # | Question | For |
| --- | --- | --- |
| Q1 | What will production's values be for `STRICT_BID_ELIGIBILITY_ENABLED`, `KYC_ONBOARDING_ENABLED` and `FULL_BUYER_ONBOARDING_ENABLED`? Test must be set to match for the P0 run. Unset means on in test and off in production. | Owner |
| Q2 | Will `NEXT_PUBLIC_ENGLISH_ONLY_AUCTIONS` stay at its default (only English and buy-now biddable) in production? If sealed or Dutch lots will be offered, B-11 bidding becomes P0. | Owner |
| Q3 | D1 (LAX Account at launch) and D3 (org module visible): these decide whether I-22, the Account-only X rows, G-01 and X-09 are P0. | Owner |
| Q4 | Will Google sign-in be on in production (`GOOGLE_CLIENT_ID`/`_SECRET` set)? Apple is off on test, so it cannot be tested there. Is Apple planned? | Owner |
| Q5 | Is a hybrid or saleroom sale planned in the first month after cutover? This decides whether B-12 is P0. | Owner |
| Q6 | May the test run talk to ATG's production GAP with a "Private test" sale, given there is no ATG staging? If not, the T rows are skipped and ATG is proven only in the production smoke (cutover W9). | Owner |
| Q7 | Which inbox may receive test mail (E-06)? Is reading the Postmark test-server activity acceptable for evidence? | Owner |
| Q8 | Should a cloud job run the headless block (section 6.1)? It needs `SEED_ACCOUNT_PASSWORD`, outbound access to the test hosts and, for staff, a stored TOTP secret for one check account. Or should all of it be run from the owner's machine? | Owner |
| Q9 | Is Turnstile configured on `test-auth.lax.bid`? If so, should automated runs use Turnstile's test keys on test? | Owner |
| Q10 | Is a read-only Postmark API token for the test server acceptable for G-E? | Owner |
| Q11 | Which accounting system is live on test at the time of the run (Xero or Zoho Books)? This changes A-17 and the P-02 "posted" check. | Owner |
| Q12 | Should the gaps in section 7 (G-A to G-E) be built before the run, or only after the cutover? Building G-A and G-D first adds about 2–3 days but makes the re-runs after fixes mostly automatic. | Owner |
| Q13 | Passkeys stay off at launch (`PASSKEYS_ENABLED=false`)? If on, X-04 becomes P0. | Owner |
