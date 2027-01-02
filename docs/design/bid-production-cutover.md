# LAX Bid production cutover: release → main

Status: **plan, docs only** (first written 2026-11-24, updated on 2026-11-25, twice on 2026-11-26,
on 2026-11-28 and on 2026-11-29).
Decisions D1 to D4 and D35 were approved on 2026-11-24 as recommended (section 10.1), with one
precondition: no cutover step (production infra, release freeze, rehearsal on a production copy)
starts until the verification loop in section 6.1 meets its exit criteria.
Nothing in this document is built, deployed or changed by the PR that adds it. Statements come
from this repository, with file paths given, except the production facts in section 3.2, which
were read read-only from production on 2026-11-26 (no secret values). Anything still unconfirmed
from production, the private `LAX-UK/auction-infra` repository or GitHub environment settings is
an **open question** (section 10).

**Scope of the cutover: auth, LAX Account and Bid only.** Shop and lax.art stay off in
production; their sign-in clients are registered disabled.

Snapshot used: `origin/main` at `3a84d3781` (28 Nov 2026; earlier versions used `adf52c55f`,
`4fd7baa2d`, `94e175c1` and `87515672b`), `origin/release` at `8778460e5` (28 Nov 2026; it was
`71d3ee707` until 27 Nov, see "What changed (28 Nov)"). The counts below are from the
`71d3ee707` snapshot: merge base
`1d1d845d6` (29 Jun 2026). Main is 1,749 commits ahead of release; release has 360 commits that
are not on main (66 of them non-merge). Main's last migration is `0421` (30 Nov).

## What changed (29 Nov)

**D14 is now B: the window runs during the LAX Auctions sale, at a quiet hour.** The sale
"Contemporary Art & Prints" is published on the platform and on `auctions.lax.bid`. It opens on
Sun 29 Nov at 18:00 GMT, and its lots close one by one from Sun 13 Dec at 19:00 GMT. The window
no longer waits for the sale to close. Section 7.1 covers what bidders see, the notice, the
sign-in decision point and a rollback that leaves the sale running. Its conditions:

1. LAX Auctions sign-in with a LAX account works, or it is switched off on both sides before the
   window: the platform's white-label site is back on its own sign-in, then `ATG_SSO_ENABLED=false`
   on our side. Today the platform still refuses our signed token, and we are waiting on the
   platform.
2. A notice on `auctions.lax.bid` covers the window.
3. The production database rehearsal (P4) is done first. It still waits on the DigitalOcean
   managed-database limit: the team has 4 clusters today (checked with `doctl databases list`),
   and the rehearsal needs 6.
4. Every gate is green, and the owner gives a go for the window itself.
5. `ATG_WHITE_LABEL_ENABLED` and `ATG_ACM_VALIDATION_ENABLED` stay on in W2 and in every rollback
   apply. Only `ATG_SYNC_ENABLED` is paused during the window.

**Gates since 28 Nov:**

- **G6 done.** #1788 merged on main (closing, finished and result states); its release port is
  #1789.
- **G7 done.** The six `ATG_SSO_*` GitHub `prod` variables are set and match the live auth
  component (checked 29 Nov: same names and values; the shared secret is a separate `prod`
  secret, compared by name only). `auction-infra#78` is merged.
- **G8 done.** `auction-infra#79` (the cookie-shield Worker's sign-in redirect) is merged.
- **G3b done.** Release head is `9cfeb3359` (#1790, 28 Nov) and is frozen there.
  `APPROVED_RELEASE_HEAD` names it, and the parity ledger has a row for each of the eleven
  release commits after `71d3ee707` (#1768–#1790). Main's pair for #1790 is #1791 (`21dbe17e0`).
- **Production's migration ledger now has 134 rows** (read-only, 29 Nov). #1790 applied release
  `0136_atg_white_label_sale_link` on 28 Nov. #1791 maps it to main's `0234a` (adopt) with the
  same hash as the production row. Once #1791 merges, normalisation expects **9 release rows
  (8 adopt, 1 archive-only)**, and the migrate Job logs **8 "Adopted" lines**, not 7. Sections
  3.1, 3.5 and W5 and W7 read with that change.
- **New gap G9: the maintenance page is not on `auction-infra` main.** The Worker module, its
  tests and the `maintenance_enabled` input exist only on `auction-infra#54` (open since 1 Nov;
  it also carries Shop storefront components that this phase doesn't ship). Without it, W1 has
  nothing to apply. A focused `auction-infra` PR must add the maintenance module for the Bid
  hosts only (`lax.bid`, `api.`, `auth.`, `ws.`, `account.`), never `auctions.lax.bid`, with the
  copy in section 7.1. Merge it before W1.
- **The first read-only plan of `auction-infra#74` ran on 29 Nov** (`terraform-plan-prod.yml`,
  `infra_ref=prod/cutover-auth-account-bid`). It stops at its own input checks: 18 GitHub `prod`
  secrets and variables from P2 step 1 aren't created yet. They are the four proxy ranges
  (`AUTH_`, `API_`, `WEB_`, `ACCOUNT_TRUSTED_PROXY_CIDRS`), the Bid and Account client secrets,
  the BFF and Account session keys, the machine-client secrets, `API_SSR_CLIENT_IP_TOKEN`,
  `ALERT_LINK_SECRET`, `XERO_TOKEN_DEK_KEY` and the Terraform state-bucket keys. Section 7, P2.

**Production activity, read on 29 Nov.** Read-only aggregates from the production database:
counts by hour and weekday, with no rows or personal data read. The quietest six hours are
01:00 to 07:00 GMT. Over the last 90 days, that block holds 5.2% of sign-ins (new sessions) and
5.1% of new accounts. The peak hour (12:00) alone holds 11%. Monday is the quietest weekday
for sign-ins, new accounts and email sent. Bidding on lax.bid is not a factor: no bid has been
placed on lax.bid in the last 30 days. Bids in the LAX Auctions sale are placed on the
platform, not in our database. Section 7.1 has the recommended window.

## What changed (28 Nov)

**Release moved after the freeze.** Nine commits landed on `release` on 27 and 28 Nov. They
cover sign-in to LAX Auctions (the white-label auction site on `auctions.lax.bid`), the
privacy notice and the public wording. Release head is now `8778460e5`. Each change has to be
on main before the window, or the cutover takes it away from production. Section 2.1 is the
checklist. Checked with `git log origin/release --since=2026-11-25` and the merged PRs.

- **App behaviour: carried over, with one exception.** Every release app change has a merged main counterpart:
  #1770, #1776, #1779, #1781, #1772 and #1787. Main's sign-in is rebuilt: LAX Account's issuer
  signs the token, and Bid supplies the bidder details over the internal identity boundary. It
  keeps the same `ATG_SSO_*` names and routes. The staff refusal and the sign-in loop fix
  (release #1771) are part of #1770. The return-address checks are the same code on both
  branches, apart from an import path. The exception is the lot cards' LAX Auctions state badge
  on the lot page. Release has it; on main it arrives with #1788.
- **Not yet on main:** the closing, finished and result states for LAX Auctions sales (#1788,
  open). Their release port is in progress, so they need a row in the ledger too (G6).
- **Gap: the sign-in settings exist only on the live app (G7, blocks W1 and W2).** The seven
  `ATG_SSO_*` settings were added straight to the live auth component, not through Terraform.
  The GitHub `prod` environment has only the shared secret; none of the six plain variables. An
  apply replaces the whole app spec, so any of these would turn LAX Auctions sign-in off:
  - the W2 apply of `auction-infra#74`, because `auction-infra` main's prod layer doesn't declare
    the settings. That is `auction-infra#78`, still open;
  - any prod apply on the old workflow fallbacks (sign-in off, `utf8`). Production runs with
    sign-in on and a different secret encoding. #1754 now passes every value by name only, and
    stops an ephemeral prod plan or apply that lacks them;
  - a Terraform apply from `release` before the window, for example to change an ATG
    variable, because release's workflows have the same fallbacks.

  The fix is P2d: create the six variables with the live values, then merge `auction-infra#78`.
- **Gap: the LAX Auctions sign-in redirect is not on `auction-infra` main (G8, blocks W1).**
  The Cloudflare Worker that sends the white-label authorise and logout paths to
  `auth.lax.bid` is live. On 28 Nov, `auctions.lax.bid/account/en-gb/authorise` returned a 302 to
  `https://auth.lax.bid/account/authorise/`. It was applied from the branch of
  `auction-infra#79`, which is still open. The Worker script on `auction-infra` main doesn't
  have the redirect, so the W1 persistent apply (the maintenance page) would put the old
  script back. Merge #79 before any persistent apply from main.
- **G3 has to run again (G3b).** `APPROVED_RELEASE_HEAD` on main still names `71d3ee707`, and
  the parity ledger has no rows for the nine commits. Normalisation refuses any other head. Set
  it to the final frozen head once the closing-states port lands, and freeze release again.
  Release's `packages/db` has changed since `71d3ee707`: release #1790 adds `0136_atg_white_label_sale_link`. It is mapped as the ninth row (adopt `0234a`), so `APPROVED_RELEASE_HEAD` must also move to the head that includes it.
- **A LAX Auctions sale is now running.** It opens on 29 Nov and its lots close from 13 Dec,
  19:00 GMT. W1's maintenance page covers `auth.lax.bid`, so white-label bidders couldn't sign
  in during the window. W2's "white label off" would take `auctions.lax.bid` down. New decision
  D14 (section 10.1).
- **New start-up need on main:** with `ATG_SSO_ENABLED=true`, main's auth refuses to start
  without `IDENTITY_MACHINE_CLIENT_ID` and `_SECRET`. Release has no such check. Both are
  already in `auction-infra#74` (section 4.1).
- **Main-only additions production gains at cutover:** #1782 to #1785. They add the refusal,
  can't-sign-in and sign-out-failed pages, LAX Account naming LAX Auctions, the details form,
  and back-to-exact-page. All are in the W9 smoke (section 7).

## What changed (26 Nov, afternoon)

**Later on 26 Nov:**

- **Rehearsal and Q17 in progress.** The rehearsal runs on a fork of the production database,
  locked by firewall and destroyed the same day (P4). A test-only diagnostic for Q17 is running.

- **G3 is done.** #1753 merged: `APPROVED_RELEASE_HEAD` is `71d3ee707` and the parity ledger is
  complete. Release is frozen at `71d3ee707`. The dispute alert to finance staff and the ops
  inbox is merged (#1755). Main is at `adf52c55f`; no new migration.
- **OIDC client registration (W8) is a manual step.** Production has no job that runs it. With
  #1757, the operator runs `pnpm --filter @auction/db db:configure-oidc-clients` with
  `NODE_ENV=production`, the owner database URL, `OIDC_CLIENT_SECRET_LAX_BID_WEB`,
  `OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB` and
  `OIDC_DISABLED_CLIENT_IDS=lax-shop-web,lax-art-web,lax-shop-admin`. The three Shop and lax.art
  secrets are then not needed (sections 1.2, 3.4 and 7).
- **New required auth setting `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS`** (#1756): auth refuses to
  start in production without it. Production `bid` (in `auction-infra#74`); test `bid,shop`
  (`auction-infra#75`, merged and applied 26 Nov). Section 4.1.
- **"Download my data" products setting** (#1758, in progress) collects the export only from the
  products an environment runs. It must land before W7.

- **Production infra changes are written and in review.** `LAX-UK/auction-infra#74` adds main's
  new production settings additively, the account component (one `professional-xs` instance
  behind `account_enabled`), the `account.lax.bid` DNS record, a web instance-count variable
  (default 2; W7 sets 1), `org_module_hidden` (default `true`; W7 sets `false`), plan-time
  checks for `CHECK_IN_TOKEN_SECRET` and `XERO_TOKEN_DEK_KEY`, and `/health/ready` health checks
  for auth and account. Monorepo #1754 passes 17 new `TF_VAR_*` values through the prod plan and
  apply workflows. **Order:** the owner creates the new GitHub `prod` secrets and variables, then
  #1754 merges, then #74 merges. Before the window #74 is **plan only**; its first apply is W2.
- **The first apply also lands older drift.** Notably it turns on Turnstile for release auth's
  sign-in captcha while release still runs. Before the go decision, confirm release sign-in works
  with Turnstile on; otherwise remove it in the rollback apply (section 7).
- **G3 is in review:** #1753 sets `APPROVED_RELEASE_HEAD` to `71d3ee707` and completes the parity
  ledger. Release is frozen at `71d3ee707`.
- **Decisions on 26 Nov:** account deletion asks only the products in an explicit setting (Bid
  only for now; #1756); Shop and lax.art OIDC clients are registered **disabled** (code PR in
  progress); the unallocated-dispute alert goes to finance staff and always to the ops inbox
  (#1755); account runs on one extra-small instance; `SILENT_SSO_ENABLED` and `WEB_ORIGINS` in
  production match test; no sales for the next two weeks, and the next sale runs through ATG.
  #1755, #1756 and the disabled-client PR are gates before W7 and W8.
- **Production facts (read-only, section 3.2):** database 38 MB; migration ledger 133 rows;
  0 pending account deletions; one healthy Xero connection whose tokens are **plaintext**, so W8
  sealing and `XERO_TOKEN_DEK_KEY` are required (Q9); `oauth_application` is empty, so W8 must
  register the clients (Q4); `pg_trgm` is installed (Q13); images run on the rolling `:prod` tag
  (Q6), so P7's `move_rolling_tag=false` is essential.

## What changed (26 Nov, morning)

Twenty-five PRs merged to main after the previous version (#1722 to #1751). All are deployed
to the test environment and checked there. What changes for the cutover:

- **Every audit fix PR is merged.** The last round-1 and round-2 fixes are in: Shop dispute
  hold, refund resend and payee gate (#1722), the issuer token-endpoint limit (#1728, the round-2
  launch blocker), the seller lot-ended notice and saleroom check-in (#1730), and both P2
  bundles (#1731, #1732). A third audit round found **no launch blocker**; its P1s are fixed
  (#1734 reinstate-payment AML gate and lowered maximum at the reserve lift; #1736 Bid and
  Account sign-in start limit). LAX-Admin-only staff can now be suspended or restored only by an
  administrator (#1741, checked on test 26 Nov). The audit table in section 6.1 is updated.
- **Fixes from the test walk on 25 and 26 Nov:** sign-out now ends the sign-in in every product
  (#1739); a lot leaves "Opening…" without a reload (#1740); no errors or signed-out flash right
  after sign-in (#1742); staff two-step sign-in, forced set-up and returning sign-in complete
  (#1743, #1745, #1748); Bid admin bid order, bidder names, scheduled maximums and the
  maximum-replay race (#1744, #1749); Bid client fixes (#1746); masked paddle numbers in the
  public bid history (#1747); Better Auth's unused session and password endpoints return 404
  (#1750); phone spacing on the lot page (#1751).
- **Staff two-step is Required on test** and was checked end to end: forced set-up on first
  sign-in and a returning sign-in with a code both reach Bid admin. This is the D35 launch state.
- **Two migrations were missing from the window range.** `0418` (#1718, bid
  `max_auto_bid_set_at`, metadata-only) was already on main at the last snapshot and is now
  listed; `0419` (#1722, `shop_refund.submit_generation`) is new. Both are additive and safe on
  live data. The window now migrates `0128`→`0419` (284 journal entries; section 3.3).
- **Settings.** One rename must happen in production `auction-infra`: the ws component still
  sets `OIDC_ISSUER` (plus an unused `JWKS_URL`), but main's ws reads `OIDC_ISSUER_URL` and
  stops without it. Test was renamed in `auction-infra` #73 after the same mismatch stopped every
  test deploy from 24 Nov evening; production `main.tf` still has the old name. This is now step
  P2a with its own check (section 7). The new Bid and Account sign-in start limits (#1728,
  #1736) read `TRUSTED_PROXY_CIDRS` and `TRUSTED_CLOUDFLARE_PROXY_CIDRS` on web and account;
  they belong in Q17 with the other proxy ranges (section 4.1). No other setting was added.
- **Test environment:** the seed account password is now a secret on test
  (`SEED_ACCOUNT_PASSWORD`); the local default in this repository no longer signs in there. The
  test database is marked as a seed target (`demo_seed_target`). Production must never carry
  that mark; W9 checks it.
- **E2E gate.** Merged: R-AA4 (#1723), the live two-bidder journey (#1724), staff two-step and
  payments/staff (#1725) and P0 batch 2 (#1733). The Bid `@journey` specs run weekly only, not
  on PRs; the 25 Nov run passed every Bid journey but failed one smoke check, so there is no
  fully green run yet. A third batch is being built. **The exit criterion (every P0 flow passes
  twice) is not met.**
- **Decisions.** D1 to D4 and D35 are approved; D5 is still open. Four product decisions from
  the test walk are added as D6 to D9 (section 10.1). Q14 to Q16 and Q20 are closed.

**Still open on 2026-11-26:**

- The verification loop: every P0 flow passing twice on test (E2E batch 3 in progress; the Bid
  `@journey` specs have no fully green run yet).
- AA P1-5 (N29): the client-IP settings text in this plan; closed when this PR merges.
- Q17: the App Platform ingress range for the proxy settings, on test and production (test
  diagnostic in progress).
- P2a: ws `OIDC_ISSUER_URL` in production `auction-infra`: carried by `auction-infra#74`
  (`terraform/ephemeral/prod/cutover_settings.tf`); verified in its plan diff.
- Sentry: the project `lax-prod-account` exists (created 26 Nov in `lax-bid`, team
  `lax-engineering`). The owner still adds the GitHub `prod` secret `SENTRY_DSN_ACCOUNT` (P2c);
  until then, LAX Account errors in production are not reported.
- Owner decisions D5 to D9 (section 10.1).
- Added on 26 Nov afternoon: #1754 then `auction-infra#74` (plan only), #1756 deletion
  products, #1757 Shop/lax.art clients registered disabled, #1758 Download my data products,
  and the Turnstile check on release sign-in. Closed: G3 (#1753) and the dispute alert (#1755).

## What changed (25 Nov, morning)

Eight more PRs merged to main after the entry below (#1718 to #1721, #1723, #1726, #1727 and
#1729; main is now at `94e175c1`). The second
round of audits (branches `review-notes-audit-r2-auth-account` and
`review-notes-audit-r2-bid-money-staff`, run on `5f544eb2`) confirmed the merged round-1 fixes
hold and found new items. What changes for the cutover:

- **Round-1 P0 and P1 fixes now merged:** bidding proxy rules (#1718), unallocated-dispute alert
  and payout hold, and the LAX Admin staff 2FA guard (#1719), the seller-org capture/refund guard
  and payout onboarding link restriction (#1720). So G2 is done (section 2). Still open
  round-1 fix: #1722 (three Shop items). Still an owner decision: Shop payouts P1-7 (D5).
- **New round-2 findings** (section 6.1): 1 P0 and 7 P1 (the auth audit's N-P1-3 and the bid
  audit's N1 are the same bug). Fixed on main: the account-deletion banner (#1729),
  an AML hold set after checkout opened (#1727, N3) and the close price after a suspended leader
  is skipped plus ending a saleroom sale that holds a draft lot (#1726, N1 and N5). Open:
  the issuer token-endpoint rate limit (N-P0-1, #1728), seller lot-ended notice and saleroom
  check-in re-approval (N2 and N4, #1730). P2 bundles are open as #1731 and #1732.
- **Token scope and websocket sessions** (#1721, round-1 P2s) are merged: unscoped issuer JWTs
  are no longer minted, so the P5 run must include the Bid and Account sign-in roundtrips.
- **Settings.** No new variable, secret or migration in any PR merged or open since the last
  entry. But the value of `AUTH_TRUSTED_PROXY_CIDRS` matters more than the entry below said:
  the start-up check only requires it to be non-empty, so a Cloudflare-only list passes and
  quietly brings back the global-limit problem. It must be the ingress range (section 4.1).
  #1728 changes how the issuer's token-endpoint limits are keyed (per authenticated client and
  grant instead of per caller address); it adds no setting, but it makes the proxy and address
  settings no longer the only thing between Bid's visitors and one shared 30-a-minute bucket.
  Until it merges that bucket is a launch blocker.
- **E2E gate.** Only one P0 regression spec from the plan runs in CI on main today: R-AA4
  (`apps/web/e2e/auth-routing.spec.ts`, #1723). Two more are open: #1724 (live two-bidder
  journey, R-BJ1, R-BJ2, R-BJ3, R-BJ5) and #1725 (staff two-step and policy switch, seller money
  guard: I-13, R-AA3, A-18, R-PS1). Both audits note that CI flushes the rate-limit keys, which
  hides the issuer limit problem; one cutover-gate journey of N sign-ins without flushing is
  added to section 6.1.
- **Open owner questions:** unchanged D1 to D5; Q17 now also asks for the ingress range (not
  Cloudflare's) for `AUTH_TRUSTED_PROXY_CIDRS`. Added Q20 and Q21 (section 10).
- No change to scope, the database lineage step, cookies, DNS or the window shape. The window
  still migrates `0128`→`0417`.

## What changed (earlier on 25 Nov)

Nineteen PRs merged to main after the first version (#1697 to #1717). The ones that change the
cutover:

- **Gates.** G1 is done (#1707). G4 and G5 are done (#1704). G2 has a fix open (#1719, not merged).
  G3 is still open: `APPROVED_RELEASE_HEAD` still names `44be9ee8` (section 2).
- **More settings now stop a component at start-up in production** (section 4.1):
  `AUTH_TRUSTED_PROXY_CIDRS` and a bad `AUTH_TRUSTED_PROXY_HOPS` stop auth (#1717);
  `API_SSR_CLIENT_IP_TOKEN` stops api and web (#1712, #1717); a missing or localhost
  `OIDC_ISSUER_URL` stops ws (#1704). These must be in `auction-infra` before P5 and the window,
  and on test too, because test runs with `NODE_ENV=production`.
- **One new migration, `0417`** (#1699): inserts one category row. Safe on live data; the window
  now migrates `0128`→`0417` (section 3).
- **Three pre-launch audits** found 6 P0 and 21 P1 issues. 16 are fixed on main, 10 have fix PRs
  open (#1718 to #1720, #1722), and 1 waits for an owner decision (Shop payout deductions).
  The end-to-end test plan (`docs/design/bid-auth-e2e-test-plan.md`, #1705) is now the
  verification gate, and it needs every P0 and P1 fixed (section 6.1).
- **New owner decision D5:** Shop payouts carry no VAT or commission deduction (audit P1-7), so
  Shop Connect transfers stay off at launch (sections 4.2 and 10).
- **Runbook:** P1, P2, P5, W7, W9 and rollback are updated for the above (section 7).
- No change to scope, the database lineage step, cookies, DNS or the window shape.

## Summary for the owner

- **What ships:** the six components that `.github/workflows/app-deploy-prod.yml` deploys today
  (api, auth, ws, worker, migrate, web), plus the ClamAV and event images that production already
  runs, all built from one commit whose content is exactly `main`.
- **Sign-in works with `apps/auth` alone.** It does not need `apps/account` or
  `apps/shop-identity`. But main's web sends profile, email change, two-factor, sessions and
  account-deletion pages to `https://account.lax.bid`, which production does not run. Either
  `apps/account` ships in the same window, or those settings pages are broken at launch. This
  is the main scope decision (**D1**).
- **The database is the hard part, and it is already designed for.** Production's migration
  history (release lineage, ends at release `0135`) is refused by main's runner as it stands.
  Main ships a checked, dry-runnable "normalise then adopt" step for exactly this
  (`docs/engineering/release-main-parity.md`, "Migration lineage"). Two things are stale and
  must be fixed on main first: `APPROVED_RELEASE_HEAD` still names `44be9ee8`, not `71d3ee707`,
  and the parity ledger has no rows for release's last 10 commits.
- **Two release fixes were missing on main.** The sealed-lot price mask on the sales list
  (release #1456) is now rebuilt on main (#1707). The email alert for unmatched Stripe disputes
  (release #804) is now fixed on main (#1719), so decision D2 is moot.
- **The pre-launch audits are fixed, but not yet proven by the E2E gate.** Three audit rounds
  ran. On 2026-11-26 every P0 and P1 fix is merged; the only P1 left is a decision (Shop payouts,
  D5, with transfers kept off) and the client-IP text that this plan adds (AA P1-5). Every
  finding still needs its regression flow passing twice on test (section 6.1), and that exit
  criterion is not met yet.
- **The cutover is one maintenance window, not a rolling deploy.** Migration `0153` drops 22
  columns from `user` that release code still reads, so every release component must be stopped
  or isolated before the migrate job runs. That makes the window the riskiest step. Rollback is
  "restore the database to the pre-window restore point and redeploy release's pinned images".
  Per-migration rollback across about 280 migrations is not practical.
- **Everyone is signed out once** (cookies move from shared `Domain=.lax.bid` to host-only), and
  **staff without an authenticator app are made to set one up** at their next sign-in (D35). That
  forced set-up and the returning staff sign-in were checked end to end on test on 2026-11-26.
- **Efficient path:** fix the code and config gaps on main now, in parallel. Rehearse on a
  restored copy of production in an isolated environment and time it. Run the full end-to-end
  test on the test environment. Then, after the owner's go, run one window of roughly 4–6 hours
  (the exact figure comes from the rehearsal). Since 29 Nov (D14 = B) it runs during the LAX
  Auctions sale at a quiet hour, recommended a Monday from 01:00 to 07:00 GMT (section 7.1).

---

## 1. Scope

### 1.1 What ships

On main, `app-deploy-prod.yml` still deploys on `push` to `release`
(`.github/workflows/app-deploy-prod.yml:2-4`). It gates on green CI for the exact commit
(`ci-gate`, `scripts/ci/require-ci-success-for-sha.mjs`), builds images through
`.github/workflows/build-images.yml`, then deploys with `.github/actions/app-platform-deploy`
and checks only `https://api.lax.bid/health/ready`.

| Component | Image / Dockerfile | Notes on main vs release |
| --- | --- | --- |
| api | `apps/api/Dockerfile` | Adds accounting-domain, background-runtime, finance-runtime, identity-contracts, lot-lifecycle-app, stripe-connect and others. Auth code moved out of the API (see section 4). |
| auth | `apps/auth/Dockerfile` | Rewritten: isolated install of `@auction/auth-app...`. No longer uses `db`, `email`, `queues` or `sms`. Sets `SENTRY_RELEASE` from `IMAGE_SHA`. |
| ws | `apps/ws/Dockerfile` | Bearer-only; the issuer variable was renamed (section 4). |
| worker | `apps/worker/Dockerfile` | Adds accounting-zoho-books, identity-db, image-processing, finance and lifecycle runtimes. |
| migrate | `docker/migrate.Dockerfile` | Runs `node packages/db/dist/migrate-prod.js` as App Platform's pre-deploy Job (`docs/architecture/06-deployment.md:200-208`). |
| web | `apps/web/Dockerfile` | Adds `identity-rp` (the Bid BFF that signs users in through auth), marketing-ui, staff-ui. Build args now come from `auction-infra` `web-build/prod.env` (`scripts/ci/web-build-args.sh`), not from the in-repo `infra/web-build/prod.env`. |
| clamav | `apps/clamav/Dockerfile` | Already in production; the worker requires it (`apps/worker/src/env.ts:639-644`, and the same on release). |
| event | `apps/event/Dockerfile` (`build-push-event` job, prod only) | Already in production on release (`origin/release:.github/workflows/build-images.yml:150-191`); main still builds it (`build-images.yml:275-321`). |

**Side effect of main's build step:** main's matrix (`scripts/ci/build-images-matrix.mjs`) builds
all 13 images, including shop, shop-identity, shop-api, shop-admin, account and art, whenever
`components` is empty. `app-deploy-prod.yml` passes no `components`. If any of those builds fails,
the production deploy is skipped. The rolling `prod` tag is moved only for api, auth, ws, worker,
migrate, web and clamav (`build-images.yml`, tags expression at about line 204).

### 1.2 Runtime dependencies on apps production does not run

| From → to | Where | Effect if the target is absent | Can it be switched off? |
| --- | --- | --- | --- |
| web → `account.lax.bid` | `apps/web/src/lib/lax-account-url.ts:22` (`DEFAULT_LAX_ACCOUNT_ORIGIN`); permanent redirects in `apps/web/next.config.ts` and `legacy-dashboard-redirects.ts` for profile, account, email-change confirmation, addresses, security, 2FA and sessions; also links in settings, nav, footer and the delete-account notice | **Wide, soft breakage:** users cannot change email, manage 2FA or sessions, or delete their account from Bid | **No.** The build arg `NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN` only changes where the links point. |
| web telephone bidding → account | `telephone-participation-gate.tsx:53-54` ("The verified mobile number is kept in LAX Account") | Users without a verified mobile cannot register for telephone bidding. Since #1710 the issuer's legacy phone endpoints are disabled, so LAX Account is the **only** place to set or change the number | No |
| auth → account | Links in security-notice and email-change emails and hosted pages (`apps/auth/src/index.ts`, `packages/auth/src/hosted-auth/pages/confirm.ts`, `two-factor-setup.ts`) | Dead links in emails | `LAX_ACCOUNT_ORIGIN` is optional, but defaults to account.lax.bid |
| auth → shop-api | `SHOP_API_INTERNAL_BASE_URL` (`apps/auth/src/env.ts:33-37`: with none set, deletion is blocked) | Self-service account deletion fails closed | Leave unset (fails safe) |
| auth → api | `API_INTERNAL_BASE_URL` for verification and reset emails | **Hard**, but api ships | — |
| api → shop-api, account | `SHOP_API_INTERNAL_URL` (503 when unset, `apps/api/src/infrastructure/http-art-listing.gateway.ts:25-31`); `LAX_ACCOUNT_PUBLIC_ORIGIN` for email links | Art-listing actions return 503; dead email links | Leave unset |
| worker → shop-api | Only when Zoho artwork/QC/print modes are not `off` (`apps/worker/src/env.ts:212-248`) | None while those modes are off | Yes (default `off`) |
| web → shop/art/admin links | `lib/ecosystem/product-directory.server.ts`, `lib/admin/load-staff-products.ts` | Links omitted when unset | Yes |
| auth start-up → product origins | `apps/auth/src/env.ts:244-293`: `SHOP_ORIGIN`, `LAX_ART_ORIGIN`, `SHOP_ADMIN_ORIGIN` must be non-localhost HTTPS in production | **Auth will not start** if they are left at their localhost defaults | Set them to the planned hostnames; the apps need not exist yet |
| OIDC client registration → all five confidential clients | `packages/db/src/scripts/configure-oidc-clients.ts` registers `lax-bid-web`, `lax-shop-web`, `lax-art-web`, `lax-shop-admin` and `lax-account-web` (`packages/identity-contracts/src/clients.ts`) and refuses `OIDC_CLIENT_IDS` subsetting in production | **Bid sign-in fails** until `lax-bid-web` is registered | **Yes, with #1757:** `OIDC_DISABLED_CLIENT_IDS=lax-shop-web,lax-art-web,lax-shop-admin` registers those three disabled and with no secret, so only the Bid and Account secrets are needed |
| auth account deletion → other products | `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS` (#1756) lists the products asked before an account is deleted | **Auth will not start** in production without it | Set to `bid` in production (`auction-infra#74`) |
| Download my data → other products | Export products setting (#1758, in progress) | Export would try products production does not run | Collect only from the products the environment runs; must land before W7 |

**What this means.** Sign-in and bidding need only auth, web (the BFF) and api. But main's Bid
has no switch that hides the LAX Account pages. **Decision D1 (owner):**

- **Option A (recommended): ship `apps/account` in the same window.** It is already built by the
  prod image build and pinned by `terraform-apply-prod.yml` (`TF_VAR_account_image_tag`). It
  needs DNS for `account.lax.bid`, its OIDC client secret (needed anyway, see above) and its env
  in `auction-infra`. D34 in `docs/architecture/02-decisions.md` says production has no account
  component, DNS or OIDC secrets in Terraform yet, so this is extra infra work, but it removes a
  user-facing hole.
- **Option B:** launch without account. Settings, email change, 2FA management, session list,
  account deletion and phone verification for telephone bidding are broken until it ships.
  Support must handle these by hand.

## 2. Parity: release-only changes since divergence

The rule is that release-only work is rebuilt on main, never cherry-picked
(`docs/engineering/release-main-parity.md`, opening paragraph). Method:
`git log --cherry-pick --right-only --no-merges origin/main...origin/release` (57 commits after
removing 9 that are patch-identical on main), grouped by feature, each checked against main's code.

| Change | Release commit(s) | Main equivalent or GAP | Checked |
| --- | --- | --- | --- |
| Strip reserve amounts from public and bidder lot reads; sort open sealed lots by starting price | `71d3ee707` #1468 | `7a455817c` #1469: `maskLotForPublicView` / `presentCatalogueRowForViewer` in `apps/api/src/lib/lot-public-view.ts`; sort in `packages/persistence/src/repositories/lot/lot-list-filters.ts` | In code |
| Hide sealed lot price from checkout figures and lists | `d68d5e6b4` #1456 | **Partial. GAP on the sales list.** Lot detail and dashboard mask before pricing (`catalog-lot-read-http-application.service.ts`, `user-dashboard-read.service.ts`). But `apps/api/src/services/sale-list-read.service.ts:124` maps preview lots with plain `mapLotToSummary`, so an open sealed lot's `currentPrice` reaches non-staff viewers. Release masks it (`origin/release:apps/api/src/services/sale-list-read.service.ts:101`, `maskSealedLotPriceForViewer`). | In code |
| ATG: fee mismatch kept on cancelled sales, returning error reported | `89dd77093` #1255 | `99e381abf` #1254 (patch-identical); `apps/worker/src/integrations/atg/atg-sync-service.ts` | In code |
| ATG: Live shown unavailable until fees confirmed | `2e0f82400` #1252 | `7f0e2b79f` #1251; `packages/types/src/atg.ts`, `atg-settings-section.tsx` | In code |
| ATG: independent tick steps and fee read-back | `7518baa2c` #1247 | `50005f465` #1246; `atg-fee-check.ts`, `atg-fee-verifier.ts` | In code |
| ATG: LAX's own address for a sale without a venue | `7d9e750b0` #1243 | `c5250cc13` #1244; `venueFor()` in `atg-mappers.ts` | In code |
| ATG: VAT sent as a multiplier | `49326f33d` #1241 | `789350441` #1242 (patch-identical); `gapVatMultiplier` in `atg-mappers.ts` | In code |
| ATG: venue address required before sending | `7acfbd526` #1240 | `9403db64e` #1239; `atg-mappers.ts:68-70` | In code |
| ATG: charges sent with every auction | `b56a630e3` #1237 | `ab662b625` #1236; `atg-fees.ts` | In code |
| Unmatched Stripe disputes recorded and alerted; won dispute reversed only after a clawback | `a73ece0c7` #804 | **Re-designed, with a GAP.** `4029e77c1` #800 and `68a3ad206` #821. Every dispute becomes a `dispute_case`; unmatched ones become `needs_allocation`, with a metric and the admin Disputes queue (`apps/api/src/services/disputes/dispute-case-recorder.ts`). Reversal only after clawback: `packages/domain/src/dispute-case.ts:142-153`. **No email alert:** main has no `dispute-unmatched-admin-notice` template and no worker fan-out for `dispute_case.needs_allocation`. | In code |
| Private-test ATG drafts hidden | `44be9ee83` #790 | `8f1fd8ab9` #791 | Ledger |
| ATG White Label sync, cookie isolation, per-sale settings, badge, TimedStart, `.jpg` names | #509, #512, #667, #668, #734, #737 | #587–#590, #666, #732, #735, #738 | Ledger |
| Two-factor lockout columns; worker table grants; refund notice backlog skip; offline probe | #576, #715, #776 | #574, #725 (backlog skip deliberately archive-only), #775 | Ledger |
| Buyer KYC, onboarding, strict eligibility, interests, rollout hardening | `e5a2edebf`, `8e341b590`, `ae6e8765d`, `3cc8ed6e6`, `f9e060dfa`, `794eec4ad`, `1c0f97d27`, `6a6cc3320`, `c89b8fcae`, `99d20e3da`, `b557a2868`, `55e1d7f70`, `96a20f18e`, `0af613c6d` | Ledger rows and same-titled main commits (`ba0e946b5`, `241813c3b`, `8d9918fae`, `994e18a6f`, `871f9b70b`); migrations `0137`–`0139` | Ledger + title |
| Bid blocker UX; marketing prompts; CI secret-scan scoping | `172873265`, `d5a422082`, `3e8a1fb3e`, `f634d8bb7`, `91a048b37` | Ledger rows. `91a048b37` is a key rename in a file main re-designed. | Ledger; `91a048b37` title only |
| UTM attribution rollout and build fixes | `938e5c659`, `158601300`, `c63b1a88b`, `7d1e47f55`, `206a50705`, `21975dbc9`, `4408ad448` | #309, #315 (migration `0135`), `b3f4c6433`; `redis-oauth-attribution.store.ts` | Ledger; build fixes title only |
| Onsite/hybrid schedule saves | `df7e91ace`, `dc4e98335`, `6a016d781` | `1adcca316` #317 | Ledger |
| Registration/resend, 2FA email, Turnstile, footer tagline | `a63e645f4`, `bf8f63cb9`, `6f1042966`, `00231d4a7`, `85ce35bac` | Ledger rows (hosted identity) | Ledger |
| Press hub | `6dda9ec2c`, `1d7c6dddb`, `7e8d3e4f5` | Duplicates on main `39b640e38`, `6b271ad4a`, `1e29727e4` (`apps/api/src/routes/press.ts`) | Title + files |
| Release-only noise | `9638d365a` (test helper), `98469fb8e` + revert `0cecb410d`, `8ef91aa6c` (lint) | None needed | Title |

**Before the window, on main (normal PRs to main, then to test).** Status on 2026-11-26:

| Gate | Work | Status |
| --- | --- | --- |
| G1 | Mask sealed prices in the sales-list previews, as on release #1456 | **Done**, #1707 (with its parity ledger row) |
| G2 | Email alert for unmatched Stripe disputes (`dispute_case.needs_allocation`), or the owner records that the admin queue plus metric replaces it. Either way, add a ledger row | **Done**, #1719 (staff alert and payout hold; also audit payments P1-2). The ledger row is still to be checked with G3 |
| G3 | Ledger rows in `docs/engineering/release-main-parity.md` for the 10 release commits after `44be9ee8`; set `APPROVED_RELEASE_HEAD` in `packages/db/src/release-lineage-mapping.ts:14` (and its test fixture) to the frozen release SHA | **Done, #1753** (merged 26 Nov 07:05). `APPROVED_RELEASE_HEAD` is `71d3ee707` and the nine missing ledger rows are added (#1468, #1255, #1252, #1247, #1243, #1241, #1240, #1237, #804). Release is frozen at `71d3ee707` |
| G4 | ws fails start-up without a real `OIDC_ISSUER_URL`; `docker-compose.prod.yml` uses the new ws names | **Done**, #1704 |
| G5 | `terraform-plan-prod.yml` passes the same `TF_VAR_*` set as apply | **Done**, #1704, with a CI guard (`scripts/ci/verify-terraform-prod-var-parity.mjs`) |
| G3b | Release moved after G3 (section 2.1). Add ledger rows for the release commits after `71d3ee707`, and move `APPROVED_RELEASE_HEAD` (and its test fixture) to the final frozen head | **Done.** `APPROVED_RELEASE_HEAD` is `9cfeb3359` (#1790, 28 Nov); ledger rows for #1768–#1790. Release is frozen at `9cfeb3359` |
| G6 | Closing, finished and result states for LAX Auctions sales on main | **Done:** #1788 (main), #1789 (release port). Record the pair in the ledger with G3b |
| G7 | LAX Auctions sign-in settings survive every Terraform apply | **Done** (28 Nov): the six GitHub `prod` variables match the live auth component; `auction-infra#78` merged; #1754 passes the values by name and checks them |
| G8 | The LAX Auctions sign-in redirect in the cookie-shield Worker is on `auction-infra` main | **Done:** `auction-infra#79` merged (28 Nov) |
| G9 | The maintenance page (W1) is on `auction-infra` main, for the Bid hosts only, with the LAX Auctions line in its copy (section 7.1) | **Open.** Only on `auction-infra#54`, which also carries Shop components. Needs a focused PR |

For G3: release's `packages/db` is unchanged since `44be9ee8`
(`git diff --stat 44be9ee8 origin/release -- packages/db` is empty), so no new migration rows are
needed.

**Freeze release** from the day G3 merges (promotion checklist step 1 in the parity doc). Any
further release hotfix moves the approved head again.

The audit fixes (section 6.1) are not gates G1–G5, but the end-to-end test cannot be signed off
without them, so in practice they block the window too.

### 2.1 Release changes after the 26 Nov freeze (carry over)

Checked 28 Nov. Source: `git log origin/release --since=2026-11-25`, each merged PR, and main's
code. A ticked box means main has the same behaviour today. An unticked box is a gap. Each
pair also needs a ledger row (G3b).

| | Release change | Release | Main counterpart | Notes |
| --- | --- | --- | --- | --- |
| [x] | Sign in to LAX Auctions with a LAX account (`/account/authorise/`, `/account/logout/`, HS256 token to the platform's identity host) | #1768 `5e9ded4c9` | #1770 `64bceb996` | Rebuilt for main. LAX Account signs; Bid supplies the bidder over `/internal/identity`. Same seven `ATG_SSO_*` settings; the audience, paths and token lifetime are constants on both branches |
| [x] | Staff accounts refused; no sign-in loop after a revoked session | #1771 `dd80d3bad` | #1770 | `STAFF_MAY_USE_WHITE_LABEL = false` in `white-label-sign-in.policy.ts`. Every hand-off to Bid names its reason, and `sign_in` or `two_step` starts a fresh sign-in. Main also asks for two-step where it's required |
| [ ] | Production Terraform for the auth settings | #1769 `32a46764c` (release's in-repo Terraform and workflows) | Workflows: #1773. Variables and auth env: `auction-infra#78` (**open**). By-name values and the settings check: #1754 | Gap G7 |
| [x] | LAX Auctions sale link: staff-entered page of the sale for the Register and Bid buttons, optional sign-in first behind `ATG_SSO_LINKS_ENABLED` (off) | #1790 | This change | Same column, API, public field and link builder. Migration `0234a_atg_white_label_sale_link` is byte-identical to release `0136` and adopted. Ledger row added; `APPROVED_RELEASE_HEAD` still to move |
| [ ] | The seven settings set on the live auth component, outside Terraform (27 Nov) | no PR | GitHub `prod` variables `ATG_SSO_ENABLED`, `ATG_SSO_SECRET_ENCODING`, `ATG_SSO_ISSUER`, `ATG_SSO_TENANT_ID`, `ATG_SSO_IDENTITY_URL`, `ATG_SSO_RETURN_HOSTS` | **Gap G7. Owner:** create them with the live values (P2d). The secret `ATG_SSO_SHARED_SECRET` is already there |
| [x] | Accept the platform's relative callback path as `redirectUrl` | #1775 `389347649` | #1776 `0973290f5` | |
| [x] | Accept a relative `returnUrl` | #1777 `fceaeb7ae` | #1776 | |
| [x] | Refused links go to a branded page with a way back | #1778 `455b202cc` | #1779 `d35b8e4fc` | Main also has #1783 (refusal, can't-sign-in and sign-out-failed pages) |
| [x] | Sign-out accepts a same-site path; dot segments that resolve to `//host` are refused | #1780 `5973b5ff9` | #1781 `b899ba5dd` | `resolveSameSite` is identical on both branches |
| [x] | Privacy notice: London Auction Xchange LTD is the controller; section on LAX Auctions sales | #1774 `c6f43dbea` | #1772 `9ca858998` | Main reads the controller from `legalEntityFor("bid")` and adds the company number |
| [x] | "LAX Auctions", not "ATG", on public sale and lot pages; before, live and ended phases | #1786 `8778460e5` | #1787 `3a84d3781` | On main, the panel component decides the phase. Release's lot page also shows a state badge on the lot cards; on main it comes with #1788 (G6) |
| [x] | Closing, finished and result states; no LAX price on LAX Auctions lots | #1789 `40cddb497` | #1788 `e58d4acdb` | G6. Main first, then the port |
| [ ] | Cloudflare Worker: white-label authorise and logout paths redirect to `auth.lax.bid` | `auction-infra#79` (applied from its branch, **open**) | Same PR. The Worker is in `auction-infra` only | Gap G8. Merge before any persistent apply from `auction-infra` main |
| [x] | `APPROVED_RELEASE_HEAD` and the ledger rows for the above | — | G3b | `APPROVED_RELEASE_HEAD` is `9cfeb3359`; rows in `docs/engineering/release-main-parity.md` |

`auction-infra#78` and `#74` both edit `terraform/ephemeral/prod/variables.tf`. Merge #78 first,
and re-run #74's plan once #78 is on main.

## 3. Database

### 3.1 How production's history gets onto main's lineage

Production's ledger (`drizzle.__drizzle_migrations`) holds release `0000`–`0136`. `0000`–`0127`
are the same migrations on both branches, but production's ledger rows for them are not all
main's: four differ (`0069` re-stamped by main after production ran it, `0098` recorded with
its original file hash, `0055` and `0077` never recorded although their objects exist; see
"Migration lineage" in `docs/engineering/release-main-parity.md`). Release `0128`–`0136` are nine rows whose stamps collide
with main's own (`docs/engineering/release-main-parity.md`, "Migration lineage"). Main's runner
stops on them ("Migration history diverged at 1788000004000"; `packages/db/src/migrate-runner.ts:124-156`).

The mapping is already built and tested:

| Release row | Main equivalent | What happens |
| --- | --- | --- |
| `0128_marketing_attribution` | `0135_marketing_attribution` | Adopted (recorded, SQL not run) |
| `0129_user_category_interests` | `0137_user_category_interests` | Adopted. Running it would mark every buyer since August as finished with interest onboarding. |
| `0130_buyer_interest_categories` | `0138_buyer_interest_categories` | Adopted |
| `0131_complete_buyer_interest_categories` | `0139_complete_buyer_interest_categories` | Adopted |
| `0132_atg_sync_links` | `0131a_atg_sync_links` (same stamp) | Adopted |
| `0133_two_factor_lockout_columns` | `0222_two_factor_lockout_columns` | Adopted |
| `0134_atg_sale_settings` | `0234_atg_sale_settings` (same stamp) | Adopted |
| `0135_payment_refund_notify_skip_backlog` | none | Archived only; its effect is already in production data |
| `0136_atg_white_label_sale_link` | `0234a_atg_white_label_sale_link` (same stamp) | Adopted |

Steps (sources: `packages/db/src/scripts/normalise-release-lineage.ts`,
`release-lineage-normalisation.ts`, `release-lineage-archive.ts`, `release-lineage-adoption.ts`,
`release-lineage-mapping.ts`):

1. **Normalise, dry run:**
   `pnpm --filter @auction/db db:normalise-release-lineage --release-head=<frozen release sha>`,
   using the owner connection. It runs in a read-only transaction and always rolls back. It checks
   that rows up to `0127` are main's or one of the four approved corrections, that the objects of
   `0055` and `0077` exist, and that the rows above are exactly the nine approved rows (by stamp
   and SHA-256). Expect it to list 4 corrections (record `0055`, restamp `0069`, record `0077`,
   rehash `0098`), each record line ending "its N objects exist", and 9 release rows: 8 adopt,
   1 archive-only. **This output is a gate:** anything else (another correction, a missing
   object, a refusal) stops the window. Any other difference is refused, with every
   discrepancy listed.
2. **Normalise, apply:** the same command with `--apply`. It sets `lock_timeout 10s`, takes an
   ACCESS EXCLUSIVE lock on the ledger, applies the four corrections (originals kept in
   `drizzle.__release_lineage_corrections`) and moves the nine rows into
   `drizzle.__release_lineage_archive`. Run it again: it must report "already normalised".
3. **Migrate:** the migrate Job with `PRODUCTION_MIGRATION_THROUGH=head`. It builds the declared
   online indexes first (`drizzle/online/0399*`, `0400*`, with `CREATE INDEX CONCURRENTLY`), then
   runs `0128`→`0419` one transaction per migration, adopting the eight allow-listed migrations,
   then resets application role grants (`packages/db/src/migrate-prod.ts`,
   `migrate-roles.ts:1733-2357`). The log must show exactly eight "Adopted" lines.

`packages/db/src/release-to-main-upgrade.integration.test.ts` reproduces production's ledger at
the approved head and proves this path ends with a schema equal to a fresh main build.

**The ceiling.** Main's default is `0159` (`packages/db/src/production-migration-ceiling.ts:31`);
`head` applies everything. With the default, main's code would run against a schema about 250
migrations short. The value reaches the Job through
`TF_VAR_production_migration_through: ${{ vars.PRODUCTION_MIGRATION_THROUGH || '' }}`
(`.github/workflows/terraform-apply-prod.yml`). An empty string fails closed
(`production-migration-ceiling.test.ts`). Release's `migrate-prod.ts` has no ceiling at all.

### 3.2 What must be read from production first (owner or whoever holds the prod DB credentials)

Read-only. Provided by the **owner** (or the person they name with production database access).
Paste the output into the rehearsal record; it contains no secrets.

**Read on 2026-11-26:** database size 38 MB; `drizzle.__drizzle_migrations` holds 133 rows (the
normalise dry run in the rehearsal confirms the nine approved release rows at the top); 0
accounts pending deletion; one healthy Xero connection with **plaintext** tokens;
`oauth_application` is empty; `pg_trgm` is already installed, so `0169`, `0171` and `0297` need
no `CREATE EXTENSION` rights. At 38 MB the heavy migrations in section 3.3 should take seconds,
not minutes; the rehearsal still times them. Still to read: the staff-role report, the `0384`
and `0380` checks, the auth-at-rest inventory and item 7.

1. `SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;`: the
   applied ledger. It must end at stamp `1795593720000` with the nine hashes in
   `release-lineage-mapping.ts`.
2. Row counts and on-disk sizes of the tables the heavy migrations touch: `user`, `bid`,
   `bid_user_profile` (absent before migration), `lot`, `sale`, `payment`, `payout_line`,
   `notification`, `domain_events`, `email_outbox`, `session`, `item_submission`, `legal_entity`.
3. Data conditions that can make a migration abort:
   - `0242_staff_role_cleanup` raises if any membership or pending invitation still uses
     `specialist` or `staff`. Before migrating, count that condition directly with the SQL at the
     top of `0242_staff_role_cleanup.sql` (`legal_entity_member` and pending `user_invitation`).
     `db:report-staff-role-cleanup` reads main's schema (`bid_user_profile`), so it cannot run on
     production before the migration; run it after, on the migrated copy. Run after migrating, it
     lists `private_sale.manage` and `enquiries.private_sale.read` as losses for every staff member:
     those capabilities postdate the clean-up and are excluded from its "after" roles by design
     (`CAPABILITIES_ADDED_AFTER_CLEANUP`), so that line is not a real loss.
   - `0384` aborts on duplicate unapplied-money events.
   - `0380` (buyer premium): run
     `pnpm --filter @auction/api exec tsx scripts/verify-buyer-premium-config.ts --pre-deploy`
     (read-only, `docs/runbooks/buyer-premium-tiers.md:116-140`). It reads `bid_invoice`, so it too
     runs only on the migrated copy, not on production before the window.
4. Whether the `auction_owner` role can `CREATE EXTENSION` (needed by `0169`, `0171` and `0297`
   for trigram search) on the DigitalOcean cluster.
5. Whether the auth encryption-at-rest backfill has already been applied in production (main's
   auth refuses to start in production while plaintext auth rows remain:
   `apps/auth/src/container/auth-health.ts:19-23`).
6. Whether Xero tokens are stored in plaintext (sealed by `db:backfill-xero-token-sealing` after
   `0367`).
7. For `0417`: `SELECT id, slug FROM category WHERE slug = 'handbags-accessories';`. If staff
   already made that category by hand, `0417` keeps their row and inserts nothing; record which
   id production will use.

### 3.3 Migrations by risk (main `0128`–`0419`, 284 journal entries)

**New since the first version:** only `0417_handbags_accessories_category` (#1699). It inserts one
`category` row (Handbags & accessories, Bid department 14) with `ON CONFLICT DO NOTHING`. It
touches no existing row, takes no heavy lock and runs in well under a second. It is safe on live
data and runs after `0416`. Its `0417_rollback.sql` removes the row only while nothing uses
it; in this window rollback is the restore point anyway.

**Also new, and missing from the previous version:**

- `0418_bid_max_auto_bid_set_at` (#1718): adds a nullable `bid.max_auto_bid_set_at` column with no
  default and no backfill, under `lock_timeout 5s`. Metadata-only: Postgres rewrites nothing, and
  existing rows keep the old tie-break derivation until their maximum next changes. It was
  already on main at the 25 Nov snapshot; the window range now includes it.
- `0419_shop_refund_submit_generation` (#1722): adds `shop_refund.submit_generation integer
  DEFAULT 0 NOT NULL` and a non-negative check. A constant default is metadata-only, and
  `shop_refund` is created earlier in the same run and holds no production rows (Shop is not
  live), so the check validates instantly.

No other PR merged up to `4fd7baa2d` adds a migration. The ledger must end at `0419`.

**Data-changing, on tables that already hold production rows:**

- `0129`: links onsite events to sales.
- `0140`: copies `user` profile columns into the new `bid_user_profile`. `0145` copies the
  disabled and merged flags.
- `0146`: merges duplicate `oauth_consent` rows and deletes the extras.
- `0153`: copies the onboarding date to the profile, then drops the `user` columns.
- `0154`: `UPDATE bid SET subject_id = bidder_id` on every bid.
- `0159`: copies `user` into `bid_identity_directory`.
- `0177`: legacy terms acceptance on every profile.
- `0205`, `0206`, `0207`: access markers, invitation grants and staff directory. `0205` seeds the
  staff 2FA policy **on**.
- `0224`: `user_address` → `identity_address`.
- `0236`, `0237`: consignment agreements; welcome dismissal.
- `0241`, `0242`: staff roles move to assignments; role remaps.
- `0251`: cancels or merges duplicate open payments.
- `0254`: assigns an account to existing notifications.
- `0258`: numbers item submissions.
- `0262`: converts quiet hours from UTC to London time.
- `0290`, `0299`: alert subscriptions; `projector_state`.
- `0319`: creates `bid_invoice` and its lines from `payment`.
- `0320`: `legal_entity.pay_held_since`.
- `0344`: refund backfill across all payments.
- `0348`: `sale.first_published_at` and `sale.time_zone`, which defaults existing sales to
  `Europe/London`. This is the per-sale time-zone change; it replaces release's worker-wide
  `ATG_TIMEZONE` (`origin/release:apps/worker/src/env.ts:52`, default `Europe/London`).
- `0372`: `bid_finance_setting`.
- `0380`: clears `lot.buyer_premium_rate` on lots in banded sales. The old values are kept in
  `drizzle.lot_premium_rate_before_0380`.
- `0393`: collection storage terms.
- `0402`: opt-outs move into `notification_preference`.
- `0416`: additive Zoho Bid-items columns on `artwork_register`, unused while
  `ZOHO_BID_ITEMS_MODE=off`. (The first version wrongly called this "adds a category"; that is
  `0417`.)
- `0417`: inserts one `category` row if it is missing.
- `0418`: adds a nullable column on `bid` (no rewrite, no backfill).

Most `shop_*` migrations between `0162` and `0233` fill tables created in the same run and touch
no existing rows.

**Destructive:**

- `0150`: drops `shop_identity_session.id_token`.
- **`0153_contract_user_identity_only`: drops 22 columns from `user`** (`role`, `staff_role`,
  `kyc_status`, `first_name` and others). Release code reads them
  (`origin/release:packages/db/src/schema/auth.ts`).
- `0242` and `0248`: rebuild the staff-role enums (values removed, columns retyped).
- `0293`: `DROP TABLE marketing_contact_sync_log`, which release's worker writes.
- `0309`: drops a main-only table.
- `0380`: drops the default and NOT NULL on `lot.buyer_premium_rate`.

**Likely long-running or lock-heavy.** Production table sizes are not known; the rehearsal must
time each one.

- Whole-table updates: `0154` (`bid`), `0140` and `0159` (copies of `user`), `0153` and `0177`
  (`bid_user_profile`), `0254` (`notification`), `0319` (`payment`), `0344` (payout lines).
- Table rewrites: `0242` changes column types on `bid_user_profile`, `staff_role_assignment` and
  `user_invitation`.
- Index builds without `CONCURRENTLY` on busy tables:
  - `bid`: `0154`, `0255`
  - `domain_events`: `0132`, `0384`
  - `payment`: `0251`, `0261`, `0319`, `0371`
  - `session`: `0356`, `0361`, `0365`
  - `notification`: `0254`, `0299`, `0402`
  - `email_outbox`: `0349`, `0350`
  - `lot`: `0294`, `0296`
  - trigram indexes in `0297` across `lot`, `sale` and the identity directory
- Constraint re-validation: `notification_type_check` is dropped and re-added in about 18
  migrations (`0236`–`0406`). Also `0352` on `user` and `0270`/`0348` on `sale`.

Because all of this runs with writes stopped, locks are acceptable. Only elapsed time matters.

**Changes that break running release code**, so release must be stopped before the Job starts:

- `0143` and `0153`: compatibility triggers and `user` columns removed.
- `0157` and `0158`: auth loses product-table grants.
- `0160` and `0161`: worker and API lose `SELECT` on `user`.
- `0242` and `0248`: enum values removed.
- `0293`: table dropped.
- The final role reset revokes every grant main does not list (`migrate-roles.ts:1757-1760`).

The parity doc mentions only `0160`/`0161` here (`release-main-parity.md`, promotion step 4).
`0153` comes much earlier, so the "stop release first" rule covers the whole Job.

**`0421` and `0422` must not run in the same deploy while old-release pods still serve.** `0421`
(#1801) adds the per-refund queue keys and the new writer; `0422` drops the old
`payment_refund_reconcile_payment_id_unique` key. The previous release writes the queue with
`ON CONFLICT (payment_id)`, which needs that key and fails once it is gone, so a refund that
could not be recorded would reach no finance list. Either deploy #1801 to production first and
apply `0422` in a later deploy, or drain the old release before `0422` runs. A window that stops
release before the migrate Job (above) already satisfies the second option.

### 3.4 Steps outside SQL

These are not in the promotion checklist today. Each one needs confirming in the rehearsal
(open question Q9).

| Step | When | Source |
| --- | --- | --- |
| `db:configure-oidc-clients`, run by hand: `pnpm --filter @auction/db db:configure-oidc-clients` with `NODE_ENV=production`, the owner database URL, `OIDC_CLIENT_SECRET_LAX_BID_WEB`, `OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB` and `OIDC_DISABLED_CLIENT_IDS=lax-shop-web,lax-art-web,lax-shop-admin` (#1757) | After migrate, before web takes traffic | `packages/db/src/scripts/configure-oidc-clients.ts`; test runs it in `scripts/ci/run-test-ephemeral-predeploy-migrate.sh`. **No production job runs it.** Disabling a client does not end tokens or sessions it already holds; that has no effect here, because the three disabled clients never had production tokens |
| `db:backfill-auth-at-rest` (inventory → `--apply` → `--verify`) | Before main's auth starts, if anything is pending | `docs/runbooks/auth-go-live-rollout.md`, step 3 |

The auth-at-rest backfill runs through the **Auth at-rest maintenance (prod)** workflow
(`.github/workflows/auth-at-rest-maintenance-prod.yml`), so nobody handles `AUTH_DEK_KEY`: run it with
mode `inventory`, then `apply` (which inventories, snapshots the JWKS, applies and verifies), then
`verify`. Each run needs the backup/PITR confirmation and the word `production`, and only one run
executes at a time.
| `db:backfill-xero-token-sealing` (`--apply`, `--verify`) | After old api/worker are gone and new ones run with `XERO_TOKEN_DEK_KEY` | Script header, `packages/db/src/scripts/backfill-xero-token-sealing.ts` |
| `db:report-user-read-cutover`, `db:reconcile-identity-profiles`, `scripts/ci/verify-identity-directory-drift.mjs` | After migrate (read-only checks) | `packages/db/package.json` |
| `db:backfill-identity-addresses` | After migrate (catches addresses `0224` skipped) | `packages/db/package.json` |
| Remove the stale BullMQ repeatables `purge-expired-verifications-6h` and `purge-soft-deleted-users-weekly` | After cutover | `docs/runbooks/auth-go-live-rollout.md`, step 8 |

### 3.5 Proposed database order in the window

1. Writes stopped and release components stopped or isolated (section 7, step W3).
2. Restore point taken and confirmed (W4).
3. Normalise dry run, read the plan; normalise `--apply`; re-run and expect "already normalised".
4. Migrate Job with `PRODUCTION_MIGRATION_THROUGH=head`; check for 8 "Adopted" lines and a ledger
   ending at main's last journal entry (`0421` on 30 Nov; 414 rows).
5. Run the steps in section 3.4, in that order.
6. After the window: set `PRODUCTION_MIGRATION_THROUGH` back. Once `0161` is applied, the staged
   values no longer mean anything; the docs do not say what it should be afterwards (Q10).

**Never run a release deploy after step 3.** Release's own migrator has no lineage check. Against
a normalised ledger it would try to re-run release `0128`–`0135`, including the `UPDATE` that
marks every buyer as onboarded.

## 4. Configuration

Production config on main lives in the private `LAX-UK/auction-infra` repository, checked out as
`.infra-config` (`.github/actions/checkout-infra/action.yml`). On release it was in this repo
(`origin/release:infra/terraform/ephemeral/prod/main.tf`). This section lists what main's code
requires; whether `auction-infra` already sets each value is open question Q1.

### 4.1 Required or changed, by app

Fail-fast means the app will not start in production without it.

**New fail-fast checks since the first version** (all must be set before P5 and the window; a
missing one makes the deploy fail at W7 with the variable named in the component's log):

| Setting | Component | Fails when | PR |
| --- | --- | --- | --- |
| `AUTH_TRUSTED_PROXY_CIDRS` | auth | empty with `NODE_ENV=production` | #1717 |
| `AUTH_TRUSTED_PROXY_HOPS` | auth | set to anything but an integer 1–10 (unset means 1) | #1717 |
| `API_SSR_CLIENT_IP_TOKEN` | api | unset with `NODE_ENV=production` or `APP_ENV=production` | #1712, #1717 |
| `API_SSR_CLIENT_IP_TOKEN` | web | shorter than 24 characters when `NODE_ENV=production` and `APP_ENV` is `production` or unset (`apps/web/instrumentation.ts`) | #1712 |
| `OIDC_ISSUER_URL` | ws | unset, or names localhost, with `NODE_ENV=production` | #1704 |
| `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS` | auth | unset with `NODE_ENV=production` | #1756 |
| `IDENTITY_DELIVERY_ORIGIN_OVERRIDES` | auth | optional; a malformed pair, a duplicate key, or a localhost target in production | set for the window to the internal web, account and api origins (`https://lax.bid=http://web:3000,...`) so back-channel logout and security-event deliveries skip the maintenance page; unset afterwards |

The test environment runs `NODE_ENV=production` with `APP_ENV=test`, so the auth, api and ws
checks apply on test as well; web's check does not. The ws check has already worked as intended
on test: from 24 Nov evening every test deploy stopped because `auction-infra` still gave ws
`OIDC_ISSUER`; App Platform kept the previous build running until `auction-infra` #73 renamed
the key for test. Production's `main.tf` in `auction-infra` still has `OIDC_ISSUER` (step P2a).

**Sign-in start limits on web and account** (#1728, #1736; optional, no start-up check): Bid's
BFF and LAX Account limit sign-in starts and code exchanges per visitor. They find the visitor
through `TRUSTED_PROXY_CIDRS` (default `10.0.0.0/8`) and `TRUSTED_CLOUDFLARE_PROXY_CIDRS`. If
the platform ingress is outside those ranges, every visitor shares one start budget, the same
failure as AA P0-2. Set them with the other proxy ranges from Q17, on web and on account. `scripts/ci/verify-auth-terraform-env.mjs`
now also requires `AUTH_TRUSTED_PROXY_CIDRS` in the test and prod auth env contract.

**Still checked only when first used, not at start-up** (audit auth P2-5; no fix yet): web's BFF
session key format (`/api/health/ready` catches a missing secret or Redis, not a bad key);
account's whole config (its Docker health check probes `/health/live`, which never loads it);
`REDIS_URL` on ws, auth and account defaulting to localhost; Turnstile secret without site key on
auth; `ALLOW_LEGACY_LAX_API_AUDIENCE=true` accepted on api. Check each by hand in P2 and in the
W9 smoke.

**api** (`apps/api/src/env.ts`)

| Variable | Change | Required? | Secret | Safe value |
| --- | --- | --- | --- | --- |
| `OIDC_ISSUER_URL` | now required, no localhost | Fail-fast | no | `https://auth.lax.bid` |
| `CHECK_IN_TOKEN_SECRET` | now required, ≥48 characters | Fail-fast | yes | new random value |
| `IDENTITY_MACHINE_CLIENT_ID` / `_SECRET` | new; must equal auth's pair | Fail-fast | yes | new pair |
| `ALERT_LINK_SECRET` | new, ≥32; same on worker | Fail-fast in `APP_ENV=production` | yes | new random value |
| `XERO_TOKEN_DEK_KEY` | new, 32 bytes; same on worker | Fail-fast while `XERO_CLIENT_ID` is set | yes | new key |
| `JWT_AUDIENCE` | `lax-bid-api`; `ALLOW_LEGACY_LAX_API_AUDIENCE=false` | yes | no | as stated |
| `STAFF_STEP_UP_MAX_AGE_SECONDS` | how recent a staff sign-in must be for dangerous admin actions (refund, payout, role change, erasure, KYC decision); integer 60–3600 | optional; out-of-range values stop start-up | no | leave unset (default 900, the shared staff window in `packages/identity-contracts/src/staff-step-up.ts`) |
| `API_SSR_CLIENT_IP_TOKEN` | new; **same value as web** (≥24 characters; surrounding spaces and one pair of quotes are stripped on both sides, #1712). Without it the API ignores `x-lax-client-ip`, so every server-side and BFF call is counted against the web server's address and per-visitor limits collapse into one bucket. Since #1712 the BFF sends the visitor address on every proxied call, bids included, not only `/time` | **Fail-fast** (#1712, #1717) | yes | new random value |
| `API_TRUSTED_PROXY_CIDRS` | new; peers whose forwarded client address (and client-IP token) the API believes (`apps/api/src/env.ts`). Must contain the address web's calls arrive from, or the token has no effect | defaults to `10.0.0.0/8` | no | the platform ingress / internal range, set explicitly; confirm on test (Q17) |
| `API_TRUSTED_CLOUDFLARE_PROXY_CIDRS` | new; Cloudflare edge ranges | defaults to Cloudflare's published list | no | Cloudflare's published ranges |
| `WEB_REVALIDATE_URL` / `WEB_REVALIDATE_SECRET` | new; same secret on api, worker, web | needed for cache purge (`docs/runbooks/public-page-cache.md`) | yes | set |
| `LIFECYCLE_EXECUTION_OWNER`, `ABSENTEE_REPLAY_OWNER`, `FINANCE_CRON_EXECUTION_OWNER`, `FINANCE_CRON_API_ROLLBACK` | new; must match worker | optional | no | defaults `api`, `api_rollback`, `api_rollback`, `true` (`docs/runbooks/worker-runtime-cutover.md`) |
| `COOKIE_DOMAIN`, `BETTER_AUTH_SECRET`, `AUTH_DEK_KEY`, `DATABASE_URL_AUTH`, `GOOGLE_*`, `APPLE_*`, `BREVO_WEBHOOK_SECRET`, `SHOPIFY_*`, `WORDPRESS_*` | **removed** (auth left the API; Brevo removed) | — | — | remove after cutover |

Unchanged production checks: live Stripe keys, `VERIFF_*`, `TURNSTILE_SECRET_KEY`,
`VERIFY_ORIGIN=true`, `OPS_SUPPORT_EMAIL`, `OPS_ONCALL_EMAIL`, `POSTMARK_WEBHOOK_BASIC_AUTH`,
`CRON_INTERNAL_SECRET`.

**auth** (`apps/auth/src/env.ts`)

| Variable | Change | Required? | Safe value |
| --- | --- | --- | --- |
| `IDENTITY_MACHINE_CLIENT_ID` / `_SECRET` | new | Fail-fast | same pair as api |
| `SHOP_ORIGIN`, `LAX_ART_ORIGIN`, `SHOP_ADMIN_ORIGIN` | new; HTTPS, no localhost | Fail-fast | `https://shop.lax.art`, `https://www.thelax.art`, `https://admin.shop.lax.art` (from `packages/identity-contracts/src/clients.ts`) |
| `API_INTERNAL_BASE_URL` | new; auth sends its email through the API | **Fail-fast** (the localhost default is refused in production) | internal api URL |
| `AUTH_TRUSTED_PROXY_CIDRS` | new; infrastructure proxies only, never client networks | **Fail-fast** when empty (#1717); the check only needs a non-empty value | the App Platform ingress range. Not Cloudflare's ranges alone: that passes the check but brings back one shared limit for everyone (round-2 audit, P2-20). Prove it with R-AA2 on test |
| `AUTH_TRUSTED_PROXY_HOPS` | new; proxies we run that append to `X-Forwarded-For` | **Fail-fast** on an invalid value (#1717) | unset (1, the App Platform ingress) |
| `AUTH_TRUSTED_CLOUDFLARE_PROXY_CIDRS` | new | needed when Cloudflare proxies the origin | Cloudflare's published ranges |
| `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS` | new (#1756): the products asked before an account is deleted | **Fail-fast** in production | `bid` (in `auction-infra#74`); test uses `bid,shop` (`auction-infra#75`, applied 26 Nov) |
| `LAX_ACCOUNT_ORIGIN` | new, optional | — | `https://account.lax.bid` (D1 = A) |
| `SHOP_API_INTERNAL_BASE_URL` | new, optional | — | unset (deletion fails closed) |
| `DISABLE_NEW_USER_REGISTRATION` | registration kill switch on the issuer | — | keep `false`; note it as the emergency switch (`docs/runbooks/bid-hosted-login-rollout.md`) |
| `COOKIE_DOMAIN`, `API_PUBLIC_URL`, `EMAIL_*`, `POSTMARK_*` | **removed**; cookies are host-only, email goes through the API | — | remove after cutover |
| `ATG_SSO_ENABLED` | LAX Auctions sign-in (release #1768, main #1770). Release production already has it, set on the live app | must match production today | the live value, from the GitHub `prod` variable (G7) |
| `ATG_SSO_LINKS_ENABLED` | web and API, same value in both. Web: Register and Bid buttons on ATG-run sales and lots go through our sign-in first (main, with release #1790). API: the "Closing starts today" email says to sign in with lax account. Off until LAX Auctions accepts the sign-in token | Optional, default `false` | `false`. Set `true` only after a real sign-in has succeeded |
| `ATG_SSO_SHARED_SECRET` | the token signing key (secret: sensitive in Terraform, `SECRET` env on auth) | Fail-fast when enabled | GitHub `prod` secret (already there) |
| `ATG_SSO_SECRET_ENCODING` | `utf8` or `hex`: how the key bytes are read | must match production today | the live value, from the GitHub `prod` variable. The old fallback, `utf8`, doesn't match |
| `ATG_SSO_ISSUER`, `ATG_SSO_TENANT_ID`, `ATG_SSO_IDENTITY_URL`, `ATG_SSO_RETURN_HOSTS` | the platform's issuer, tenant, identity host and return hosts (the first return host is the base for same-site paths) | Fail-fast when enabled | the live values, from the GitHub `prod` variables |
| `IDENTITY_MACHINE_CLIENT_ID` / `_SECRET` with LAX Auctions sign-in on | main's auth asks Bid for the bidder details | **Fail-fast** when `ATG_SSO_ENABLED=true` (main only) | already in `auction-infra#74` |

Unchanged: `BETTER_AUTH_SECRET` (≥48), `AUTH_DEK_KEY`, `ALLOW_HTTP_COOKIES=false`.

**ws** (`apps/ws/src/env.ts:8-9`)

| Variable | Change | Note |
| --- | --- | --- |
| `OIDC_ISSUER_URL` | **renamed from `OIDC_ISSUER`**; `JWKS_URL` removed | **Fail-fast since #1704 (G4):** ws refuses to start in production when it is unset or names localhost, so a spec that still sets only `OIDC_ISSUER` now fails the deploy instead of breaking websocket logins silently. Set `https://auth.lax.bid`. `docker-compose.prod.yml` now uses the new names. Renamed on test (`auction-infra` #73); **production `main.tf` still sets `OIDC_ISSUER`**, so the rename is a cutover step (P2a). Before #1704, ws fell back to `http://localhost:3003` without it, so signed-in sockets on test likely never verified tokens until the rename. |
| `OIDC_INTERNAL_BASE_URL` | new, optional | internal auth URL |

**worker** (`apps/worker/src/env.ts`)

| Variable | Change | Required? | Safe value |
| --- | --- | --- | --- |
| `ALERT_LINK_SECRET` | new | Fail-fast | same as api |
| `XERO_TOKEN_DEK_KEY` (+ `XERO_CLIENT_*` now read by worker) | new | Fail-fast while Xero is configured | same as api |
| `ALERTS_SEND_MODE` | new | — | `off` |
| All Zoho modes (`ZOHO_CRM_SYNC_MODE`, `ZOHO_ARTWORK_*`, `ZOHO_QC_READY_MODE`, `ZOHO_PRINT_CATALOGUE_MODE`, `ZOHO_BID_ITEMS_MODE`, …) | new | — | `off` |
| `ZOHO_BOOKS_ORG_CONFIG`, `SHOP_ZOHO_*` | new | — | unset / `false` |
| `STRIPE_SECRET_KEY`, `STRIPE_BOOKS_READ_KEYS` | new on worker | — | unset unless Books is on |
| `WEBHOOK_EVENTS_PROCESS`, `DOMAIN_EVENT_PUBLISH_VALIDATE`, `XERO_PROJECTOR_MODE`, execution owners | new | — | `false`, `off`, `off`, same as api |
| `ATG_TIMEZONE` | **removed**; each sale now has its own `time_zone` (`0348`) | — | remove; confirm production did not set a non-London value (Q12) |
| `MARKETING_CONTACT_SYNC_PROVIDER`, `BREVO_*` | **removed** (release production uses `brevo`) | — | remove; Brevo contact sync stops at cutover (D4) |

**migrate** (`packages/db/src/migrate-prod.ts`, `migrate-roles.ts`)

| Variable | Change | Safe value |
| --- | --- | --- |
| `PRODUCTION_MIGRATION_THROUGH` | new ceiling, fails closed on invalid values | `head` for the window only |
| `SHOP_APP_DB_PASSWORD` | new `shop_app` role | optional; set to create a login role |
| `APPLICATION_ROLE_GRANT_LOCK_DATABASE` | new, optional | unset |

**web** (`apps/web`)

| Variable | Change | Required? | Safe value |
| --- | --- | --- | --- |
| `OIDC_CLIENT_SECRET_LAX_BID_WEB` | new | **Yes**: throws on the first sign-in, not at start-up (`apps/web/src/lib/bff/config.server.ts`) | from the registered client |
| `BID_BFF_SESSION_ENCRYPTION_KEY` | new, 32 bytes | Yes | new key |
| `OIDC_ISSUER_URL`, `OIDC_INTERNAL_BASE_URL` | new | issuer yes | `https://auth.lax.bid` |
| `REDIS_URL` | new (BFF sessions) | Yes; defaults to localhost | managed Redis |
| `API_SSR_CLIENT_IP_TOKEN` | new; **same value as api**. Sent with the visitor address on every server-side and BFF call (`apps/web/src/lib/http/visitor-ip.server.ts`); unset, the API counts every visitor against the web server's address | **Fail-fast** in production (#1712, `apps/web/instrumentation.ts`) | same value as api |
| `NEXT_PUBLIC_LAX_ACCOUNT_ORIGIN` (build) | new | no | depends on D1 |
| `NEXT_PUBLIC_FORCE_ORG_MODULE` (build) | **removed** from the Dockerfile | — | the org module becomes **visible**; release production hides it (`origin/release:infra/web-build/prod.env`). Decision D3. |
| `NEXT_PUBLIC_COOKIE_DOMAIN` | kept, only for consent and attribution cookies and to expire the old acting-entity cookie (`apps/web/src/lib/legal-entity/client-acting-context.ts:73-81`) | — | `.lax.bid` |

**Terraform variables** (`git diff origin/release origin/main -- .github/workflows/terraform-apply-prod.yml`):

- **Added:** Zoho credentials and modes, `alerts_send_mode`, `email_from_by_product`,
  `xero_token_dek_key`, Shop/Stripe-Shop flags, `storefronts_public`, `art_editorial_enabled`,
  `enable_auth_ssf_delivery`, `production_migration_through`, `maintenance_enabled`,
  `maintenance_allowed_ips`, `lax_art_dns_enabled`, and per-component image tags.
- **Removed:** Brevo, Shopify, WordPress, `sentry_release`.
- `terraform-plan-prod.yml` was missing five that apply passes (`alerts_send_mode`,
  `email_from_by_product`, `zoho_artwork_sync_mode`, `zoho_artwork_writeback_mode`,
  `zoho_artwork_webhook_secret`). **Fixed by #1704 (G5)**; CI now fails if the two drift
  (`scripts/ci/verify-terraform-prod-var-parity.mjs`).
- These are **not** passed as TF vars at all and must come from `auction-infra`:
  `IDENTITY_MACHINE_CLIENT_*`, `OIDC_CLIENT_SECRET_*`, `BID_BFF_SESSION_ENCRYPTION_KEY`,
  `ALERT_LINK_SECRET`, `SHOP_APP_DB_PASSWORD`, `AUTH_TRUSTED_*_CIDRS`,
  `AUTH_TRUSTED_PROXY_HOPS` (if not 1), `API_SSR_CLIENT_IP_TOKEN` (same value on api and web),
  `API_TRUSTED_PROXY_CIDRS`, `API_TRUSTED_CLOUDFLARE_PROXY_CIDRS`, `TRUSTED_PROXY_CIDRS` and
  `TRUSTED_CLOUDFLARE_PROXY_CIDRS` on web and account, and ws `OIDC_ISSUER_URL`. Because several of these now
  stop start-up, check the names (never the values) in the live spec in P2.

### 4.2 Feature flags at launch

The rule is: launch with production behaving as it does today, with every new integration off.
Turn things on one at a time afterwards.

| Area | Setting | Launch value | Source |
| --- | --- | --- | --- |
| Zoho CRM | `ZOHO_CRM_SYNC_MODE`, `ZOHO_CRM_LEAD_CONVERSION` | `off`, `false` | `apps/worker/src/env.ts` |
| Zoho catalogue master / artwork / QC / print / Bid items | `ZOHO_*_MODE` | `off` | `apps/worker/src/env.ts`; `docs/design/zoho-catalogue-master.md` |
| Zoho Books | `ZOHO_BOOKS_ORG_CONFIG` unset; DB `accounting_source_setting` stays `xero=live, books=off` | off | `packages/db/drizzle/0368_accounting_tables.sql`; `docs/design/books-go-live-and-xero-removal.md` (production go-live is a separate later step) |
| Xero | stays live; `XERO_PROJECTOR_MODE=off`, `XERO_API_WRITES_DISABLED=false`, `XERO_WEBHOOK_INBOX_MODE=legacy` | as today | `docs/runbooks/worker-runtime-cutover.md` |
| Background ownership | `LIFECYCLE_EXECUTION_OWNER=api`, `ABSENTEE_REPLAY_OWNER=api_rollback`, `FINANCE_CRON_EXECUTION_OWNER=api_rollback` on **both** api and worker | defaults | same runbook |
| ATG | `ATG_SYNC_ENABLED` | **`false` for the window**, then back to `true` only after the ATG smoke check | `terraform-apply-prod.yml`; `docs/integrations/atg.md` |
| ATG white label | `ATG_WHITE_LABEL_ENABLED`, `ATG_ACM_VALIDATION_ENABLED` | **`true` throughout** (D14 = B). Turning either off takes `auctions.lax.bid` or its certificate away while the sale runs | `auction-infra` persistent layer |
| LAX Auctions sign-in | `ATG_SSO_ENABLED` (auth), `ATG_SSO_LINKS_ENABLED` (web; on main with #1791) | the value decided at the section 7.1 decision point; links stay off until a real sign-in works | GitHub `prod` variables (G7) |
| ATG per-sale settings and time zone | `0234` (adopted) and `0348` (`Europe/London` for every existing sale) | no flag; check each upcoming ATG sale's zone and settings | parity doc |
| Strict bid eligibility, KYC onboarding, full buyer onboarding | `STRICT_BID_ELIGIBILITY_ENABLED`, `KYC_ONBOARDING_ENABLED`, `FULL_BUYER_ONBOARDING_ENABLED` | **set explicitly** to today's production values; unset means off in production | parity doc, promotion step 6 |
| Marketing prompts / attribution | `MARKETING_PROMPTS_ENABLED`, `MARKETING_ATTRIBUTION_ENABLED` | as today | `apps/web/src/lib/marketing/prompts/rollout.server.ts` |
| Stripe (Bid) | live keys | on (as today) | `apps/api/src/env.ts` |
| Stripe Shop / Shop / lax.art | `SHOP_*`, `STOREFRONTS_PUBLIC`, `ART_EDITORIAL_ENABLED`, `LAX_ART_DNS_ENABLED` | `false` | `terraform-apply-prod.yml` |
| Shop Connect transfers | `SHOP_CONNECT_TRANSFERS_ENABLED` | **`false`**, and stays off until D5 is decided: Shop payout lines are the full VAT-inclusive price with no commission or VAT deduction (audit payments P1-7) | `terraform-apply-prod.yml`; `apps/shop-api/src/env.ts` |
| Postmark | api only now (auth sends through api) | as today; inbound replies `ENQUIRY_INBOUND_REPLIES_ENABLED=false` | `apps/api/src/env.ts` |
| Email alerts | `ALERTS_SEND_MODE` | `off` | worker env |
| Self-serve collection / delivery in payment | `COLLECTION_SELF_SERVE_ENABLED`, `DELIVERY_IN_PAYMENT_ENABLED` | `false` | api env |
| Passkeys, SSF, identity merge, FedCM | `PASSKEYS_ENABLED`, `enable_auth_ssf_delivery`, `IDENTITY_MERGE_ENABLED`, `FEDCM_ENABLED` | `false` | auth env |
| CSP | `CSP_ENFORCE` | unset (report-only) | `apps/web/src/middleware.ts` |
| Maintenance page | `MAINTENANCE_ENABLED` + `MAINTENANCE_ALLOWED_IPS` | **on during the window only** | `terraform-apply-prod.yml` |

## 5. Infrastructure

All of this is owner or infra work in `auction-infra`, reviewed with `terraform-plan-prod.yml`
(`docs/runbooks/prod-terraform-plan.md`) before any apply.

1. **Terraform source moved.** Main deleted `infra/`. Prod state and DNS are owned by
   `auction-infra` (`docs/runbooks/lax-art-production-launch.md:8`). Confirm its
   `terraform/ephemeral/prod` matches what release's in-repo Terraform last applied (Q1). Run
   `terraform-plan-prod.yml` from main and read the diff before anything else.
2. **Auth domain.** The issuer stays `https://auth.lax.bid` on both branches (`jwks-rotate.yml`,
   `terraform-apply-prod.yml` readiness checks). No new auth hostname is needed. There is no
   `id.lax.bid`.
3. **Cookies across lax.bid subdomains.**
   - Release: sessions are shared on `Domain=.lax.bid` (`COOKIE_DOMAIN`).
   - Main: the Bid session is the host-only `__Host-lax-bid-session` on `lax.bid`
     (`apps/web/src/lib/bff/session-cookie.constants.ts`). Better Auth cookies are host-only on
     `auth.lax.bid` (`packages/auth/src/server.ts`). Web expires any leftover `.lax.bid`
     acting-entity cookie.
   - Effect: **every user is signed out once** (`docs/architecture/06-deployment.md`; the
     deploy checklist). The ATG cookie-shield Worker stays as defence in depth
     (`release-main-parity.md`, ATG cookie row).
   - Remove `COOKIE_DOMAIN` from api/auth only after cutover, because release reads it while it
     runs.
4. **DNS.** None is needed for Bid itself: `lax.bid`, `api.`, `auth.`, `ws.` and `event.` exist
   today. `account.lax.bid` is needed (D1 = A, approved).

   **ws issuer setting name.** In `auction-infra` production `main.tf`, the ws component must
   set `OIDC_ISSUER_URL=https://auth.lax.bid`. Add it alongside the old `OIDC_ISSUER` before the
   window (release's ws reads the old name and ignores the new one), and remove `OIDC_ISSUER`
   and `JWKS_URL` after the cutover. This is step P2a.
5. **Web instance count.** Must be **one** until the cache-purge fan-out follow-up lands
   (`docs/runbooks/public-page-cache.md:61`; `docs/runbooks/deploy-checklist.md`). Release
   production ran `instance_count = 2` (`origin/release:infra/terraform/ephemeral/prod/main.tf:169`).
   Check web's capacity on one instance in the rehearsal.
6. **`SENTRY_RELEASE` in the app spec.** Main's deploy action fails a prebuilt-image deploy if any
   component sets it (`scripts/ci/assert-app-platform-spec.mjs`, `collectReleaseEnvOverrides`).
   Release's Terraform sets it (`origin/release:infra/terraform/ephemeral/prod/sentry_remote_state.tf:44-49`).
   Remove it before the window; this is harmless to release.
7. **Image pinning for auth.** On the rolling path that production uses, `app-platform-deploy`
   sets image tags for api, ws, worker, web, migrate and clamav, but not auth. Its post-deploy
   check expects every pinned component, auth included, to carry the deploy SHA
   (`.github/actions/app-platform-deploy/action.yml:96-111`). Confirm on the rehearsal deploy
   that this does not fail (Q6).
8. **Maintenance page.** A Cloudflare Worker toggled by `MAINTENANCE_ENABLED`, with an IP
   allow-list (`terraform-apply-prod.yml`), exists only on main's workflow. Its code is in
   `auction-infra`. It must be applied from main's workflow before the window. The apps have no
   maintenance page of their own.
9. **Database roles.** The migrate Job creates the new `shop_app` role and re-grants all four
   roles (`migrate-roles.ts`). After `0161`, api can no longer read the identity `user` table
   (`docs/architecture/06-deployment.md`).
10. **JWKS.** Signing keys stay in the database, sealed with `AUTH_DEK_KEY`. Snapshots go to
    Spaces under `secrets-backup/jwks/<env>/`. The rotate and restore workflows
    (`jwks-rotate.yml`, `jwks-restore-active.yml`) are new and dry-run by default. Take a JWKS
    snapshot as part of the restore point.

**Additive-first rule.** Every new variable in section 4 can be added to the live production spec
before the window, because release ignores variables it does not know. Variables that release
still needs (`COOKIE_DOMAIN`, `OIDC_ISSUER`, `BREVO_*`, `ATG_TIMEZONE`) are removed only after the
cutover. This keeps the window to deploy and migrate, not configuration.

## 6. Rehearsal

**Done 30 Nov on a production copy, passed on main `fee27f349`.** The first dry run refused:
production's ledger differs from release's journal in four rows from May and June (0055 and 0077
never recorded, 0069 at an older stamp, 0098 recorded with its original file). #1809 corrects
exactly those four, pinned by stamp and hash. On the run of record: copy online in 9 min 26 s;
normalise dry run listed the 4 corrections and 9 release rows; apply 6 s; re-runs (before and after
migrating) "already normalised"; migrate 525 s with 8 "Adopted" lines, ledger ending at `0421`;
schema identical to a fresh main build except the two lineage tables; the LAX Auctions sale
unchanged since its last sync. The section 3.4 scripts all ran in seconds; the auth-at-rest
inventory is not empty, so W8's `--apply`/`--verify` is required before main's auth starts. The
pre-read must compare every ledger row (stamp and hash) with release's journal, not only the count
and the last stamp. Still to rehearse: the restore repoint (Q11) and the auth-at-rest `--apply`.

**Goal:** run the exact window steps against a copy of production, record timings, and prove the
rollback. Blocking per `release-main-parity.md`, promotion step 3.

1. **Isolated copy (owner action).** Fork or restore the production cluster to a new, throwaway
   cluster by point in time (`docs/runbooks/postgres-backup-restore.md`, "fork / restore to a new
   cluster"). Record T0 to T2 as that runbook asks; this also fills in its blank RTO table. The
   copy holds real personal data: it must stay in the production account, with production-level
   access, no public endpoint, and must be destroyed afterwards.
2. **No outbound effects.** Anything pointed at the copy must have outbound side effects off:
   email to a sink (no Postmark live token), Stripe test keys, `ATG_SYNC_ENABLED=false`, Xero and
   Zoho unset, and alerts `off`. Run only the migration and read-only checks against it, unless an
   app stack with these settings is stood up.
3. **Run the database steps of section 3.5** with timings per step. The runner logs each
   migration; capture the ten slowest. Run normalise twice (expect "already normalised").
4. **Compare the schema** with a fresh main database (`pg_dump --schema-only` diff), the same
   check `release-to-main-upgrade.integration.test.ts` makes in CI.
5. **Run the section 3.4 scripts** and record their counts (auth-at-rest pending rows, Xero
   tokens, identity addresses, drift report).
6. **App smoke against the copy, if an isolated stack is available** (Q7): sign-in through
   hosted login, bid on a test lot, websocket updates, and an admin page.
   `scripts/ci/staging-deploy-smoke.mjs` and `scripts/ci/verify-bid-web-bff-roundtrip.mjs` are the
   existing drivers.
7. **Prove the rollback:** restore the copy again to its pre-normalise point and time it. That is
   the window's worst-case rollback time.
8. **Record** the results in the parity doc's checklist and size the window from them.

Separately, and also blocking: run the **full end-to-end test on the test environment** with the
candidate SHA on every component and onboarding flags at their production values. The hosted-login
parity audit (`docs/runbooks/bid-hosted-login-parity-audit.md`) must pass; its "Credentialed
completion" rows are all still unchecked today. Test runs the full stack, including account, shop
and art (`terraform-test-up.yml`), so it does not exactly match a Bid-only production if D1 = B.

### 6.1 Verification gate (P5)

The end-to-end test is now written down: **`docs/design/bid-auth-e2e-test-plan.md`** (#1705). P5
is its sign-off. It is also the verification loop that must finish before any cutover step
starts (approved 2026-11-24): inventory the flows, independent audits, automated and live runs on
test, then fix and re-test until the exit criteria below are met. Its exit criteria (its section 1), all on the final candidate SHA:

1. Every P0 flow passes **twice in a row** on test, in separate sittings at least an hour apart,
   on fresh data. A fix means a new SHA and two more runs of the affected P0 flows.
2. **No open P0 or P1.** Every P0 and P1 audit finding has its fix merged and its section 4R
   regression flow passing (twice; all R rows are P0 for this gate). A P1 flow that cannot run
   needs the owner's written reason; that is not a waiver for a defect.
3. The hosted-login parity checklist (`docs/runbooks/bid-hosted-login-parity-audit.md`) has all
   12 "Credentialed completion" rows ticked and is signed by the owner.
4. Sentry for test shows no new error classes during the runs; `/admin/failed-jobs` is empty or
   every entry is explained.
5. Both runs are recorded in the plan's run log (its section 8).

**Audit findings.** Three read-only audits of `main` at `c334af8f` (24 Nov 2026), on branches
`review-notes-audit-auth-account`, `review-notes-audit-bid-journey` and
`review-notes-audit-payments-staff` (file `audit.md`). A second round, on
`review-notes-audit-r2-auth-account` and `review-notes-audit-r2-bid-money-staff`, re-checked
`main` at `5f544eb2` on 2026-11-25: every merged round-1 fix held, and it added the rows marked
`N` at the end of the table. A third round (`R3`, 25 Nov) found no P0; its P1s are fixed and
listed after the `N` rows. Status on 2026-11-26, main at `4fd7baa2d` (`R-` is the regression
flow in the test plan's section 4R). "Merged" means the fix is on main and deployed to test; the
regression flow must still pass twice for the gate:

| Finding | Summary | Fix | Status | Flow |
| --- | --- | --- | --- | --- |
| AA P0-1 | Backup codes always fail in production (at-rest envelope) | #1710 | Merged | R-AA1 |
| AA P0-2 | All BFF traffic, bids included, shares one API rate-limit bucket | #1712 | Merged; needs `API_SSR_CLIENT_IP_TOKEN` and `API_TRUSTED_PROXY_CIDRS` right in prod | R-AA2 |
| AA P0-3 | Staff and organisation 2FA policy skipped when authorize resumes after sign-in | #1711 | Merged | R-AA3 |
| AA P1-1 | Open redirect through control characters in `next` | #1712 | Merged | R-AA4 |
| AA P1-2 | Silent sign-in with a Silver request skips the 2FA gate | #1711 | Merged | R-AA5 |
| AA P1-3 | Legacy phone endpoints change the verified number without a recent sign-in | #1710 | Merged (endpoints disabled) | R-AA6 |
| AA P1-4 | Auth rate limits global when `AUTH_TRUSTED_PROXY_CIDRS` unset | #1717 | Merged (fail-fast) | R-AA7 |
| AA P1-5 (N29) | API client-IP settings missing from this plan | this plan (section 4.1), #1717 | **Open until this plan merges** (#1702); the audit asks for the ingress range, not Cloudflare's, in `AUTH_TRUSTED_PROXY_CIDRS` | R-AA8 |
| BJ P0-1 | Proxy maximums and bidder ids in websocket frames to every viewer | #1713 | Merged | R-BJ1 |
| BJ P0-2 | Bid and auto-bid responses return the competitor's proxy row | #1713 | Merged | R-BJ2 |
| BJ P1-1 | A plain bid equal to an earlier maximum takes the lead | #1718 | Merged | R-BJ3 |
| BJ P1-2 | A maximum at or above the reserve never lifts the price to the reserve | #1718 | Merged | R-BJ4 |
| BJ P1-3 | "Earlier maximum wins" uses the wrong time | #1718 | Merged | R-BJ5 |
| BJ P1-4 | Suspended users keep bidding through maximums and absentee bids | #1716 | Merged | R-BJ6 |
| BJ P1-5 | KYC threshold ignores the bid amount | #1716 | Merged | R-BJ7 |
| BJ P1-6 | Ending a saleroom sale closes lots without settling them | #1714 | Merged | R-BJ8 |
| BJ P1-7 | A racing second payment is not recorded as unapplied money | #1715 | Merged | R-BJ9 |
| BJ P1-8 | A held invoice can still be paid through an open card Checkout | #1715 | Merged | R-BJ10 |
| BJ P1-9 | A sale with a voided lot never ends | #1714 | Merged | R-BJ11 |
| PS P0-1 | Seller organisation members can mark their buyer's invoice paid or refund it | #1720 | Merged | R-PS1 |
| PS P1-1 | Any staff role can create a payout onboarding link | #1720 | Merged | R-PS2 |
| PS P1-2 | Unallocated disputes send no alert and the seller is still paid (G2) | #1719 | Merged | R-PS3 |
| PS P1-3 | Client services can reset 2FA on LAX Admin staff and move their email | #1719 | Merged | R-PS4 |
| PS P1-3b | Client services can suspend or restore an account that holds only LAX Admin roles | #1741 | Merged; checked on test 26 Nov (client services refused, `suspended_at` stayed null) | R-PS4 |
| PS P1-4 | (Shop) open dispute stops blocking a payout once delivery is recorded | #1722 | Merged | R-PS5 |
| PS P1-5 | (Shop) "Retry refund" leaves a Stripe-failed refund pending | #1722 (migration `0419`) | Merged | R-PS6 |
| PS P1-6 | (Shop) a catalogue editor can change an artist's payee | #1722 | Merged | R-PS7 |
| PS P1-7 | (Shop) payouts are the full VAT-inclusive price, no deductions | owner decision D5 | **Open**; transfers stay off | R-PS8 |
| N-P0-1 | Issuer token endpoint: one 30-a-minute budget shared by all of Bid's sign-ins, refreshes and token exchanges, and another for Account | #1728 | Merged | sign-in load journey (below) |
| N-P1-1 (r2 auth) | Scheduled-deletion banner and "Keep my account" never show | #1729 | Merged | X-11 |
| N-P1-2 (r2 auth) | Account's calls to the issuer share one 600-a-minute ceiling | #1728 | Merged | with N-P0-1 |
| N1 / N-P1-3 (r2) | A suspended leader skipped at close leaves the next bidder invoiced at the suspended price | #1726 | Merged | B row to add |
| N2 (r2 bid) | Sellers never get the lot-ended notice (`lot-ended-seller`, a P0 email in the plan) | #1730 | Merged | B-09 |
| N3 (r2 bid) | An AML hold set after checkout opened does not stop the capture | #1727 | Merged | P row to add |
| N4 (r2 bid) | Saleroom check-in re-approves a rejected registration and overwrites its limit | #1730 | Merged | S row to add |
| N5 (r2 bid) | A saleroom sale with a draft lot cannot be ended | #1726 | Merged | S row to add |
| R3-P1-1 (r3 auth) | Bid and Account sign-in start limit: empty 429, refused attempts and silent probes counted, so a busy shared address could not open Bid | #1736 | Merged | sign-in load journey (below) |
| R3 bid/money P1s | Reinstate-payment capture skipped the AML gate; a lowered maximum at the reserve lift | #1734 | Merged | P and B rows to add |
| Test walk D88/D95 | Sign-out did not end the sign-in in the other product after two-step was turned on or off | #1739 | Merged; checked on test both directions | X-02 |
| Test walk D100 | Staff two-step Required looped back to the challenge; forced set-up ended on "Sign-in failed" | #1743, #1745, #1748 | Merged; checked on test (forced set-up and returning sign-in) | I-13, R-AA3 |
| Test walk D51 | A lot stayed "Opening…" until a reload | #1740 | Merged; checked on test | B-01 |

P2 findings do not block P5. Auth P2-1 (token scope on optional-auth routes) and P2-4
(websocket sessions outlive tokens) are fixed (#1721). Round 2's P2 bundles are merged (#1731,
#1732), and #1734 and #1736 fixed the round-3 P2s that need no decision. Still worth the owner's
eye before the window: the emailed confirmation and verification links sit unencrypted in
`email_outbox.vars` (N-P2-10, a retention decision). Better Auth's unused
`/revoke-session`, `/revoke-other-sessions`, `/revoke-sessions` and `/change-password`
endpoints are disabled (404, #1750). Of everything merged since the last version, only #1722 adds a migration
(`0419`) and no PR adds a required setting; #1728 and #1736 use the optional proxy ranges in
section 4.1.

**Which P0 specs exist.** Merged: R-AA4 (`apps/web/e2e/auth-routing.spec.ts`, #1723), the live
two-bidder journey (R-BJ1, R-BJ2, R-BJ3, R-BJ5; #1724), staff two-step, policy switch and seller
money guard (I-13, R-AA3, A-18, R-PS1; #1725) and P0 batch 2 (Account two-step, deletion and
sign-out; Bid sign-in and sign-out, bid and outbid, registration approval; #1733). Only the
Account specs and web's `@smoke`, `@roles` and `@public-a11y` specs gate PRs. The Bid
`@journey` specs run weekly (`e2e-stabilization.yml`, Monday 04:00); the 25 Nov run passed
every Bid journey but failed one smoke check, so there is no fully green run yet. A third batch
is being built. Many P0 flows are still not specced (email verification, password reset, staff
step-up, sealed lots, invoices, 3-D Secure, refunds, payouts among them) and are run by hand on
test. **The exit criterion is not met.** Two additions for the gate:

- **A sign-in load journey with no flush.** The CI browser suites flush the issuer rate-limit
  keys before and between journeys, which is why N-P0-1 and N-P1-2 were not caught. The gate
  needs one journey where about 20 distinct visitors sign in to Bid within a minute and all
  succeed, with `AUTH_TRUSTED_PROXY_CIDRS` set as in production (round-2 audit, I-04 at load;
  the 16th visitor was refused).
- **Checks to run by hand on test for the items merged since the plan:** X-11 (delete account,
  banner, Keep), X-10 (download my data; it could not be run locally, so it is unverified),
  B-09 (seller lot-ended email, #1730), and the suspended-leader close price (#1726).
  PS P1-3b (#1741) was checked on 26 Nov: client services were refused with "Only a platform
  admin can suspend or restore a staff account" and the account stayed active.
- **Test accounts.** Seeded test accounts sign in with `SEED_ACCOUNT_PASSWORD` (a GitHub test
  environment secret), not the local default in this repository. Every scripted run must read the
  secret.

## 7. Cutover runbook

**[OWNER]** marks actions that need the owner, production credentials or `auction-infra` access.

### Promotion mechanism (no force push)

Production deploys whatever lands on `release`. To make `release` exactly `main`'s content
without rewriting history:

```sh
git switch -c promote/main-to-release <main sha>
git merge -s ours --no-ff origin/release -m "Promote main <short sha> to release"
# tree == main's tree; parents: main, release. Release fast-forwards to this commit.
```

This is merged into `release` through a PR (fast-forward). Pushing it to `release` starts CI on
that SHA, then the image build, then the deploy, whose pre-deploy Job is the migration
(`app-deploy-prod.yml`; `ci.yml` runs on `push` to `release`). It must therefore land only at step
W7. `git diff <main sha> <promotion sha>` must be empty.

### Before the window (days ahead)

- P0. The verification loop (section 6.1) meets its exit criteria. Nothing below starts before.
- P1. G1–G5 merged to main and green on test (all done; G3 by #1753, merged 26 Nov).
  Every P0 and P1 audit fix merged (done on 2026-11-26 apart from D5, which keeps Shop transfers
  off). `APPROVED_RELEASE_HEAD` equals the frozen release SHA. Release is frozen. **Since 27 Nov
  this is open again:** release moved to `8778460e5`, then to `9cfeb3359`
  on 28 Nov (#1789, #1790). G6 is done; G3b waits for #1791.
  G9 (maintenance page on `auction-infra` main) is new.
- P2. **[OWNER]** In this order: (1) create the new GitHub `prod` secrets and variables that
  #1754 reads; (2) merge #1754 (17 `TF_VAR_*` values in `terraform-plan-prod.yml` and
  `terraform-apply-prod.yml`); (3) merge `auction-infra#74`. **#74 is plan only before the
  window:** run `terraform-plan-prod.yml` and read the diff, but do not apply until W2. Its
  content is the list below. **Status 29 Nov:** #1754 is merged. The first read-only plan of #74
  stopped at its input checks, because the 18 new `prod` secrets and variables listed in "What
  changed (29 Nov)" aren't created yet. Re-run the plan once they are, and read the diff.
  `auction-infra#74` adds every new variable and secret from section 4 additively
  (keep the old ones), generate `IDENTITY_MACHINE_*`, `OIDC_CLIENT_SECRET_LAX_BID_WEB` and
  `OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB` (the Shop and lax.art clients are registered disabled with
  no secret, #1757), set `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS=bid` on auth,
  `BID_BFF_SESSION_ENCRYPTION_KEY`, `ALERT_LINK_SECRET`, `XERO_TOKEN_DEK_KEY`,
  `CHECK_IN_TOKEN_SECRET` and one `API_SSR_CLIENT_IP_TOKEN` for both api and web. Set
  `AUTH_TRUSTED_PROXY_CIDRS` (and `AUTH_TRUSTED_PROXY_HOPS` only if not 1),
  `API_TRUSTED_PROXY_CIDRS` and the Cloudflare ranges. Check every fail-fast name in section 4.1
  is present on api, auth, ws and web. Remove `SENTRY_RELEASE` from the spec. Web count is a
  variable (default 2, set to 1 at W7). `org_module_hidden` defaults to `true` (set to `false`
  at W7, D3). Write `web-build/prod.env` for main. Account component (one `professional-xs`
  behind `account_enabled`) and the `account.lax.bid` record (D1 = A); auth and account health
  checks on `/health/ready`. Plan-time checks refuse a missing `CHECK_IN_TOKEN_SECRET` or
  `XERO_TOKEN_DEK_KEY`. `SILENT_SSO_ENABLED` and `WEB_ORIGINS` as on test.
- P2d. **[OWNER]** LAX Auctions sign-in settings (G7, G8), before any prod Terraform run on
  main:
  1. create the GitHub `prod` variables `ATG_SSO_ENABLED`, `ATG_SSO_SECRET_ENCODING`,
     `ATG_SSO_ISSUER`, `ATG_SSO_TENANT_ID`, `ATG_SSO_IDENTITY_URL` and `ATG_SSO_RETURN_HOSTS`.
     Copy each value from the live auth spec (`doctl apps spec get`), so a release-branch apply
     doesn't turn sign-in off either;
  2. merge `auction-infra#78`. It declares the seven variables, with the secret sensitive and
     sent as a `SECRET` env;
  3. merge `auction-infra#79`, the Worker redirect.

  **Check:** `terraform-plan-prod.yml` passes its "Check white-label sign-in settings" step, and
  its diff shows no change to any `ATG_SSO_*` key on auth. A persistent plan shows no change to
  the cookie-shield Worker script.
- P2c. **[OWNER]** Add the GitHub `prod` secret `SENTRY_DSN_ACCOUNT`, copied from the Client Keys
  page of the Sentry project `lax-prod-account` (created 26 Nov in `lax-bid`, team
  `lax-engineering`). `auction-infra#74` sets account's trace and profile sample rates to 0.05,
  as for web. Until the secret is set, LAX Account errors in production go unreported and W11
  cannot watch Account. **Check:** after W7, a test error from account appears in the project.
- P2b. Code gates on main before W7 and W8: #1756 (account deletion asks only the configured
  products; Bid only), #1758 (Download my data collects only from the products the environment
  runs) and #1757 (Shop and lax.art OIDC clients registered disabled, no secret). Done: #1755
  (dispute alert to finance staff and always the ops inbox) and G3 (#1753).
- P2a. **[OWNER]** `auction-infra` production `main.tf`: add `OIDC_ISSUER_URL=https://auth.lax.bid`
  to the ws component next to the existing `OIDC_ISSUER` (test made the same change in
  `auction-infra` #73; production's is in `auction-infra#74`,
  `terraform/ephemeral/prod/cutover_settings.tf`). Keep `OIDC_ISSUER` until the
  cutover is done. **Check:** the
  `terraform-plan-prod.yml` diff shows `OIDC_ISSUER_URL` on ws, and after the apply the live ws
  spec lists both names (`doctl apps spec get`, names only). In W7, ws must report healthy;
  in W9, a signed-in websocket connection must receive bid frames for the bidder.
- P3. **[OWNER]** Set the GitHub `prod` variables: `PRODUCTION_MIGRATION_THROUGH` stays unset
  until W6. Confirm `USE_PREBUILT_IMAGES_PROD`.
- P4. Rehearsal (section 6) passed; timings recorded; window length set.
  **Blocked (29 Nov):** a fork of the production database, firewall-locked, destroyed the same
  day. DigitalOcean refused the fork at the managed-database limit (4 clusters); a raise to 6
  is with DigitalOcean support. Must pass before the go (D14 condition 3).
- P5. `docs/design/bid-auth-e2e-test-plan.md` signed off against its exit criteria (section 6.1):
  P0 flows twice in a row, every audit R flow passing, no open P0/P1, parity checklist signed.
- P6. **[OWNER]** Go decision. Before it, confirm release sign-in still works with Turnstile on
  (the first #74 apply turns it on for release auth; check it in the rehearsal or decide to remove
  it in the rollback apply). Pick a window by section 7.1 (D14 = B): during the LAX Auctions
  sale at a quiet hour, never while a sale on lax.bid is open, nor on the sale's opening or
  closing days, and with no payout run due. Tell bidders and staff: maintenance, one-time
  sign-out, and staff must set up an authenticator app (D35). Post the LAX Auctions notice
  (section 7.1).
- P7. Pre-build: create the promotion commit and check its tree equals main. Dispatch
  `build-images.yml` with `environment=prod`, `git_sha=<promotion sha>`, `move_rolling_tag=false`
  so the images exist in DOCR before the window and do not move the live `prod` tag.

### In the window

| Step | Action | Who | Check |
| --- | --- | --- | --- |
| W0 | LAX Auctions check (section 7.1): the white-label sale page and a lot page load; the notice shows; the sign-in mode matches the decision point; the latest `atg.tick` is clean (`failed:0`). No staff edits to the LAX Auctions sale from here to W10 | **[OWNER]** + engineer | All four true; otherwise don't start |
| W1 | Maintenance page on: `terraform-apply-prod.yml` with `layer=persistent` and `MAINTENANCE_ENABLED=true`, `MAINTENANCE_ALLOWED_IPS` set to the operators' IPs (the Cloudflare Worker lives in the persistent layer). Needs G9 (the maintenance module on `auction-infra` main) and `auction-infra#79` (merged), or this apply removes the LAX Auctions sign-in redirect | **[OWNER]** | `lax.bid`, `api.`, `auth.`, `ws.` show maintenance from outside; **`auctions.lax.bid` still serves the sale**; the plan shows no change to the cookie-shield Worker script, the white-label DNS record or the certificate validation record |
| W2 | **First apply of `auction-infra#74`**, a separate `terraform-apply-prod.yml` run with `layer=ephemeral` (the layer #74 changes) and `app_image_tag=<release image SHA>` (release still runs behind the maintenance page) and `ATG_SYNC_ENABLED=false`. **`ATG_WHITE_LABEL_ENABLED` stays on** (D14 = B). Then pause BullMQ queues and the domain-event projector (`docs/runbooks/migration-rollback.md`, "BullMQ Pause And Drain") | **[OWNER]** | Plan matches the reviewed #74 diff; no `ATG_SSO_*` key changes on auth (P2d); release components healthy on the release SHA; release sign-in works (Turnstile now on); no active jobs; no ATG calls in logs; `auctions.lax.bid` still serves the sale |
| W3 | **Stop every release component** (api, auth, ws, worker, web, event) so nothing reads or writes during migration. The App Platform mechanism is open question Q5. If components cannot be stopped, W1+W2 plus a no-sale window is the fallback, and any release error logs between W5 and W8 are expected. | **[OWNER]** | No connections from app roles: `SELECT usename, count(*) FROM pg_stat_activity GROUP BY 1` |
| W4 | **Restore point:** on-demand backup / note the PITR timestamp; JWKS snapshot; `pg_dump` of `drizzle.__drizzle_migrations`; note the App Platform deployment id and release image SHAs | **[OWNER]** | Backup listed as complete |
| W5 | Normalise dry run, then `--apply`, then re-run (section 3.1) | **[OWNER]** (owner DB connection) | 9 rows; "already normalised" |
| W6 | Set `PRODUCTION_MIGRATION_THROUGH=head` | **[OWNER]** | variable visible to the Job |
| W7 | Set web count to 1, `org_module_hidden=false` and `account_enabled=true`. Merge the promotion PR into `release`. CI → image build (cached from P7) → deploy: the migrate pre-deploy Job runs `0128`→`0419`, then main's components start | **[OWNER]** merges | Job log: 8 "Adopted" lines, ledger ends at `0419`; `/health/ready` green on api, auth, ws and `lax.bid/api/health/ready`. A component that will not start names the missing setting in its log (section 4.1): add it and redeploy, which needs no rollback |
| W8 | Section 3.4 scripts: configure OIDC clients **by hand** (no production job runs it; command in section 3.4, with only the Bid and Account secrets and `OIDC_DISABLED_CLIENT_IDS=lax-shop-web,lax-art-web,lax-shop-admin`; `oauth_application` is empty today); auth-at-rest backfill if pending; **Xero token sealing (required: one live connection with plaintext tokens)**; drift and identity reports | **[OWNER]** | Each script's verify mode is clean; Bid and Account clients enabled, Shop and lax.art disabled; Xero connection still healthy after sealing |
| W9 | Smoke checks (below) from an allow-listed IP | engineer + **[OWNER]** | all pass |
| W10 | Resume queues; set `ATG_SYNC_ENABLED` back to `true`; maintenance page off; take the LAX Auctions notice down (section 7.1) | **[OWNER]** | Queues draining; first ATG tick clean (`failed:0`) and the sale's lot count on the platform unchanged; the LAX Auctions sign-in check in W9 passes from outside the allow-list |
| W11 | Watch Sentry, Cloudflare WAF, and queue depth for 60 minutes (`docs/runbooks/deploy-checklist.md`, "After production deploy") | engineer | no new error classes |

**Smoke checks (W9):**

- **Sign-in:** `/login` hosted on `auth.lax.bid` and back to `lax.bid`; sign-up
  (`/register?intent=sell`); onboarding after sign-up; 2FA challenge; step-up re-auth from
  settings; staff sign-in with forced TOTP setup (it must also apply on the first sign-in, #1711),
  then a returning staff sign-in with a code (#1743, #1748); one backup-code sign-in on the test
  account (#1710); sign-out from Bid ends the LAX Account sign-in too, and the other way round
  (#1739); `POST https://auth.lax.bid/api/auth/revoke-sessions` returns 404 (#1750).
  `verify-bid-web-bff-roundtrip.mjs` with a production test account (Q8).
- **Bidding:** a live websocket connection on a test lot in a private test sale; place a bid and
  an absentee bid; check reserve and sealed prices are hidden as a non-staff user, including on
  the sales list (G1); in a signed-out browser, check the websocket bid frames carry no maximum
  or account id (#1713), and that the public bid history shows masked paddles ("Paddle ••47")
  only (#1747); a lot that opens during the check leaves "Opening…" without a reload (#1740).
- **Per-visitor limits:** ops confirm from the api logs that bids from two test devices are keyed
  on two different visitor addresses, not on web's address (#1712, R-AA2).
- **ATG:** the admin ATG page loads; per-sale settings show; the running LAX Auctions sale shows
  its platform auction, 151 linked lots, no last error and the `Europe/London` time zone (set by
  `0348`). Sync is still paused here; the first tick is checked in W10. Don't press "Push to
  ATG" and don't edit the sale.
- **LAX Auctions sign-in** (main #1770 and #1776 to #1785), from an allow-listed address, in the
  mode chosen at the decision point (section 7.1). **If on:** from `auctions.lax.bid`, sign in
  with a production client test account. You land on the LAX sign-in, then back on the
  white-label site, signed in. A staff account is refused with the branded page. A bad link
  shows the invalid-link page with a way back. Sign-out returns to the white-label site. auth
  logs show no token and no personal data. **If off:** the white-label site's own sign-in
  works, and `https://auth.lax.bid/account/authorise/` returns 404.
- **Payments:** a Stripe payment on a test invoice with a real card for a small amount, refunded;
  the webhook is received and recorded; Xero connection status is healthy; the disputes queue
  loads.
- **Email:** a verification email and a password reset arrive (auth → api → Postmark).
- **Health:** `/health/ready` on api, auth and ws; web's revalidation endpoint answers.
- **Not a seed target:** `SELECT count(*) FROM demo_seed_target` returns 0 on production, so no
  seed or password-reset script can run against it.

### Rollback

**Trigger:** any failed step from W5 onwards that cannot be fixed within the agreed limit (set
it in P6; suggested 45 minutes), or a failed sign-in, bidding or payment smoke check.

1. Maintenance page stays on; queues stay paused.
2. **Database:**
   - If the failure is **before W7's Job started**, normalisation can be undone by moving the
     archived rows and the four corrections back. The exact steps are in "Migration lineage" in
     `docs/engineering/release-main-parity.md` and are exercised by the rollback test in
     `release-to-main-upgrade.integration.test.ts`. Restoring the W4 point is simpler and tested.
   - If the Job **started**, restore the W4 restore point. Per-migration `_rollback.sql` files
     are not a practical way back across about 280 migrations, and some are irreversible
     (`0153`, `0155`, `0242`; `docs/runbooks/migration-rollback.md`). Reconnect the apps' roles to
     the restored cluster. Q11, answered by the 30 Nov rehearsal: a restore is a new cluster with
     its own host and connection strings, so every component's database settings must be repointed
     and the new cluster's firewall must admit the app. That repoint is not yet rehearsed.
3. **Apps:** roll the App Platform app back to the W4 deployment id (DigitalOcean console
   one-click rollback, `docs/runbooks/deploy-checklist.md`), or dispatch `terraform-apply-prod.yml`
   with `app_image_tag=<release image sha>`. The release images still exist by SHA in DOCR.
4. Set `PRODUCTION_MIGRATION_THROUGH` back to unset, and restore `ATG_SYNC_ENABLED`. The new
   settings added in P2 (client-IP token, proxy ranges and the rest) can stay: release ignores
   variables it does not know. The rollback apply uses the release image SHA, web count 2,
   `org_module_hidden=true` and `account_enabled=false`. **Turnstile:** the first #74 apply
   turned on release auth's sign-in captcha. If P6 did not confirm release sign-in works with it,
   remove it in this apply.
5. **Release branch:** `release` now points at the promotion commit, so any push would redeploy
   main. Revert it with a normal revert commit (no force push) before anything else lands on
   `release`.
6. Resume queues, maintenance off, then smoke-check release as above.
7. **LAX Auctions** (section 7.1): the rollback apply keeps `ATG_WHITE_LABEL_ENABLED`,
   `ATG_ACM_VALIDATION_ENABLED` and every `ATG_SSO_*` value as they were before W2, and turns
   `ATG_SYNC_ENABLED` back on last, after release is healthy. Check the sale page on
   `auctions.lax.bid` and the first tick, then update the notice.

The rollback is tested in the rehearsal (section 6, step 7). Data written between W4 and the
rollback is lost; with writes stopped, that should be none.

### Window estimate

Section 6 replaces these estimates with measured times.

| Block | Estimate |
| --- | --- |
| W1–W4 (maintenance, drain, stop, backup) | 30–45 min |
| W5–W6 (normalise) | 10 min |
| W7: CI on the promotion SHA (the deploy waits for it, up to 90 min; `require-ci-success-for-sha.mjs`). CI gained the home Lighthouse job (#1698) and more script tests; measure in P7 | 30–60 min (unknown; measure) |
| W7: image build (cached) and rollout | 20–30 min |
| W7: normalise + migrations `0128`→`0421` | about 10 min (rehearsal 30 Nov: normalise 6 s, migrate 525 s, 288 migrations) |
| W8 scripts | 15–30 min |
| W9 smoke | 30–45 min |
| W10–W11 | 15 min + 60 min watching |

That gives **roughly 3–4 hours plus migration time**. Book **6 hours**, 01:00 to 07:00 GMT
(section 7.1). The rollback must fit inside the same 6 hours, so the hard stop is the window's end minus the measured restore time.

### 7.1 The window during a LAX Auctions sale (D14 = B)

The sale "Contemporary Art & Prints" runs on the platform and on `auctions.lax.bid` from Sun 29
Nov 18:00 GMT. Its lots close one by one from Sun 13 Dec 19:00 GMT. The window runs while it is
open.

**What stays up and what goes down**

| Surface | During the window | Why |
| --- | --- | --- |
| `auctions.lax.bid`: sale, lots, bidding | **Up.** Bidding continues | The platform hosts it. The cookie-shield Worker isn't on the maintenance host list (G9), and W2 keeps the white label on |
| The Saleroom listing of the sale | Up | The platform hosts it |
| `lax.bid`, `api.`, `ws.`, `account.lax.bid` | Maintenance page | W1 |
| `auth.lax.bid` | Maintenance page | W1. Signing in to LAX Auctions with a LAX account is paused, if it is on |
| LAX → platform sync (lot edits, results) | Paused from W2 to W10 | `ATG_SYNC_ENABLED=false`. The platform runs the sale without it while lots are open |

**What bidders experience**

| Bidder | LAX-account sign-in on | LAX-account sign-in off (the platform's own sign-in) |
| --- | --- | --- |
| Signed in on `auctions.lax.bid` | Keeps bidding. If the platform's session ends during the window, it sends them to our sign-in, which shows the maintenance page | Keeps bidding |
| Signed out, wants to bid | Can't sign in until the window ends. "Sign in" leads to the maintenance page | Signs in as usual |
| New to the sale | Can't create an account or register until the window ends | Registers as usual |
| Opens a sale or lot page on `lax.bid` | Maintenance page, with a link to `auctions.lax.bid` | Same |
| Bids on The Saleroom | Not affected | Not affected |

**Sign-in decision point (condition 1)**

- **Deadline: 72 hours before the window starts, and within the platform's UK working hours.**
  Switching the white label back to its own sign-in needs the platform's staff to reset their
  identity server, and we need a working day to check the result.
- **Keep it on** only if a production client test account has signed in end to end (white label
  → LAX sign-in → back on the white label, signed in) by the deadline. Use notice A.
- **Otherwise switch it off, in this order:**
  1. Ask the platform to put the white label back on its own sign-in and sign-up.
  2. From outside, check that "Sign in" on `auctions.lax.bid` opens the platform's own sign-in,
     not `auth.lax.bid`.
  3. Only then set `ATG_SSO_ENABLED=false`, on the live auth component and in the GitHub `prod`
     variable (G7), so the W2 apply carries the same value.
  4. Keep `ATG_SSO_LINKS_ENABLED` off. Use notice B.

  Never reverse the order. With our side off while the platform still sends bidders to us,
  nobody can sign in.
- **If neither is done by the deadline, don't start the window.** Condition 1 isn't met; move to
  the next slot.
- No sign-in change in the 24 hours before the window, during it or during a rollback. Turning
  sign-in back on after the window is a separate step with its own check.

**The notice (condition 2)**

- **Where:** a site banner on `auctions.lax.bid`, set by the platform (recommended: the platform
  owns the page). Fallback: a first line in the sale description, edited in LAX Admin and sent by
  the normal sync before W0. First confirm with the platform that editing a live sale's
  description doesn't send it back for approval. Not through our Worker: rewriting the
  white-label page from our side is a code change, and one window doesn't justify it.
- **When:** from 48 hours before the window; taken down at W10, or replaced by the overrun text.

Notice A (LAX-account sign-in on):

> **Planned maintenance, <day> <date>, 01:00 to 07:00 GMT.** Signing in with your LAX account is
> paused while we upgrade lax.bid. Bidding here continues as normal, and if you're signed in, you
> can keep bidding. If you plan to bid during those hours, sign in before 01:00 GMT.

Notice B (the platform's own sign-in):

> **Planned maintenance, <day> <date>, 01:00 to 07:00 GMT.** We're upgrading lax.bid. Bidding here
> on LAX Auctions isn't affected.

Overrun or rollback (replaces A or B):

> **Our maintenance is taking longer than planned.** Bidding here continues as normal. Signing in
> with your LAX account will be back by <time> GMT.

For B, the last sentence reads "lax.bid will be back by <time> GMT."

Maintenance page on the `lax.bid` hosts (G9), for browsers:

> **We are making improvements**
>
> LAX is offline for planned maintenance and will be back by <time> GMT. Your bids, purchases and
> account are safe.
>
> Bidding on LAX Auctions continues at auctions.lax.bid. [Go to LAX Auctions]

The button links to `https://auctions.lax.bid`. API and websocket clients get the existing JSON
503.

**Recommended window: a Monday, 01:00 to 07:00 GMT.** Based on the production aggregates in
"What changed (29 Nov)":

| Measure (last 90 days, London time) | 01:00–07:00 share | Peak hour share |
| --- | --- | --- |
| New sign-in sessions | 5.2% (quietest six hours) | 11.1% (12:00) |
| New accounts | 5.1% (quietest block starts 02:00) | 11.4% (12:00) |

| Measure (last 180 days) | Quietest weekday |
| --- | --- |
| New sign-in sessions, new accounts, email sent | Monday |

- **First choice: Mon 7 Dec, 01:00 to 07:00 GMT.** It needs every gate green and the sign-in
  decision made by **Thu 3 Dec, 17:00 GMT**. Staff are at work the same morning for support.
- **Fallbacks:** Tue 8 Dec or Wed 9 Dec, same hours.
- **Last possible start: Thu 10 Dec, 01:00 GMT.** That leaves three days for a rollback, a fix and a
  second attempt before lots start closing.
- **Never:** the opening (29 to 30 Nov), and Fri 11 to Sun 13 Dec, the run-up to the close and
  the closing day.
- **Hard stop:** if W9 hasn't passed by the window's end minus the rollback time measured in the
  rehearsal (P4), roll back. Until it's measured, plan for 05:00 GMT.
- **Limit of the evidence:** our database doesn't hold bids placed on the platform. After the
  sale's first week, ask the platform for its hourly activity on the white label. If 01:00 to
  07:00 isn't quiet there, move the window.

**Keeping the sale safe in a rollback**

1. Nothing in the window or the rollback changes the white-label resources in the persistent
   layer: the DNS record, the cookie-shield Worker and the certificate validation record. The
   plans for W1, W10 and the rollback must show no change to them.
2. `ATG_WHITE_LABEL_ENABLED` and `ATG_ACM_VALIDATION_ENABLED` stay on in every apply.
3. Sync stays paused from W2 until the side that runs (main, or release after a rollback) is
   healthy. While it's paused, LAX sends nothing to the platform, so restoring the database to
   W4 can't leave the platform and LAX out of step. The sale and lot links in the W4 point are
   the ones the platform holds.
4. The rollback apply keeps every `ATG_SSO_*` value. Release reads the same names (release #1768),
   so sign-in comes back in the mode it was in. Check it as in W9.
5. No staff edits to the sale from W0 to W10, in LAX Admin or in the platform's tools. If an edit
   can't wait, make it on the platform and copy it into LAX Admin after W10.
6. **Check in the rehearsal (P4):** after migrating the copy, the LAX Auctions sale must have
   no pending change and no last error, so main's first tick after W10 polls and doesn't push.
   The worker pushes a sale when its link has a last error, or when the sale, one of its lots or
   a lot's artist was updated after the link's `last_synced_at`
   (`hasCatalogueChangesSince` in `apps/worker/src/integrations/atg/drizzle-atg-sync-store.ts`).
   A migration that touches those rows' `updated_at` would make main re-send the whole live sale
   with its own mapper. If the rehearsal shows that, keep sync off after W10. Compare main's
   payload for the sale with what the platform holds, then decide with the owner. A push to a
   live sale must be a deliberate staff action, not a side effect of the cutover.

## 8. Risks, ranked

| # | Risk | Likelihood / impact | Mitigation |
| --- | --- | --- | --- |
| R1 | Release components keep reading or writing while `0153`+ run (columns dropped, grants revoked) | High impact | W3 stop; W1 maintenance; W2 queue pause and ATG off; a no-sale window |
| R2 | A migration aborts on production data (`0242` roles, `0384` duplicates, `0380` premium check) | Medium / window overrun | Read-only checks in section 3.2; the rehearsal on a real copy; each migration commits on its own, so fix and re-run |
| R3 | Migrations take far longer than expected (whole-table updates, non-concurrent indexes) | Medium / overrun | Rehearsal timings set the window; rollback limit agreed in P6 |
| R4 | Main starts with missing or misnamed config (auth origins, machine client, proxy ranges, client-IP token, BFF secrets, ws `OIDC_ISSUER_URL`) | High likelihood if not checked / deploy fails at W7 | More settings now fail at start-up (ws issuer, auth proxy ranges, client-IP token), so most mistakes stop the deploy loudly instead of failing silently. Additive config in P2 with a name check; the test-environment end-to-end test with the same variable set; W7 readiness checks plus W9 websocket check |
| R5 | OIDC clients not registered in production (no job does it) | High / sign-in down | W8 manual run with the Bid and Account secrets and the three other clients disabled (#1757); rehearsed |
| R6 | A release deploy runs after normalisation and re-runs release `0129` (marks every buyer onboarded) | Low / data damage | Release frozen (P1); no release push between W5 and the promotion; rollback restores the DB before any release deploy |
| R7 | LAX Account pages dead if account does not ship | Removed by D1 = A (approved) / support load if account infra slips | Account component and DNS in P2; the window does not start without them |
| R8 | Everyone signed out; staff forced to set up TOTP | Certain / support load | Announce in P6; staff guide ready. Forced set-up and returning staff sign-in checked on test (#1743, #1748). An Administrator can switch the requirement off in Bid admin › Settings › Security if someone is blocked |
| R9 | No email for unmatched disputes (G2). (Sealed prices on the sales list, G1, fixed by #1707.) | Fixed by #1719 (merged); confirm the alert on test | Confirm in P5; D2 is moot |
| R15 | An audit fix is merged but its flow was never proven, or a new P0/P1 appears in the E2E runs | Medium / launch with a known money or bidding bug | All fix PRs merged on 26 Nov; P5 requires every R flow passing twice; no waiver for a defect (test plan exit rule 2) |
| R17 | Production ws still sets only `OIDC_ISSUER`, so main's ws does not start (this stopped every test deploy from 24 Nov evening until `auction-infra` #73) | High if missed / live updates down at W7 | P2a adds `OIDC_ISSUER_URL` beside the old name, checked in the plan diff and the live spec; W7 ws health; W9 signed-in websocket check |
| R16 | `API_TRUSTED_PROXY_CIDRS` (or web and account `TRUSTED_PROXY_CIDRS`) does not cover the address calls arrive from on App Platform, so limits are shared again | Medium / 429s in a busy sale, refused sign-ins | R-AA2 and the sign-in load journey on test; W9 per-visitor check; Q17 |
| R10 | Rolling `prod` tag moved before the deploy, so a component restart pulls main images onto the old schema | Medium (production runs on the rolling `:prod` tag, Q6) | P7 builds with `move_rolling_tag=false`; W2 applies with the release image SHA |
| R11 | Production copy used in the rehearsal leaks personal data or sends real emails or ATG/Stripe calls | Low / serious | Section 6, steps 1–2: isolated, outbound off, destroyed afterwards |
| R12 | Web on one instance cannot carry peak load | Low-medium | Measure in the rehearsal; keep the window outside sale days |
| R13 | Brevo contact sync stops (removed on main) | Certain | Owner decision D4 |
| R14 | Restore takes longer than expected or changes connection strings | Medium / long rollback | Rehearse the restore; Q11 |
| R19 | `SENTRY_DSN_ACCOUNT` not set in GitHub `prod`, so LAX Account errors are unreported | Certain until set / blind spot after launch | Project `lax-prod-account` exists; P2c: owner adds the secret from its Client Keys page before the window |
| R22 | A Terraform apply drops or changes the LAX Auctions sign-in settings, or the persistent apply removes the Worker redirect | High if missed / no one can sign in to LAX Auctions | P2d: GitHub `prod` variables set and `auction-infra#78` and `#79` merged (done 28 Nov); #1754's check step stops a plan or apply without them; W1 and W2 checks |
| R23 | The window or its rollback disturbs the running LAX Auctions sale: white label turned off, the cookie-shield Worker changed, or the sale re-pushed by main's first tick | Low if the 7.1 rules hold / bidding on the sale stops or its lots change | Section 7.1: white label and certificate validation on in every apply; plans show no change to the persistent white-label resources; sync paused W2 to W10; no edits to the sale; the rehearsal check that the first tick only polls |
| R24 | LAX-account sign-in to LAX Auctions is neither working nor handed back to the platform by the deadline, or is switched in the wrong order | Medium (the platform still refuses our token on 29 Nov) / nobody can sign in on the white label | Section 7.1 decision point 72 hours ahead; switch-off order (platform first); no window without condition 1 |
| R25 | No maintenance page to apply at W1 (G9) | Certain until G9 merges / W1 can't start | A focused `auction-infra` PR for the Bid hosts only, merged and plan-checked before the go |
| R26 | Signed-out white-label bidders can't sign in during the window (sign-in on) | Certain for the window / lost bids from late joiners | Quiet hours (7.1); notice A from 48 hours before; window never on the opening or closing days |
| R18 | The first `auction-infra#74` apply (W2) lands older drift on release, notably Turnstile on release auth's sign-in | Medium / release sign-in broken during rollback | Confirm release sign-in with Turnstile on before P6; W2 check; remove it in the rollback apply if needed |

## 9. Efficient sequence and timeline

Work that can start **now, in parallel**:

| Track | Work | Who | Rough effort |
| --- | --- | --- | --- |
| A. Code on main | G1, G2, G4, G5 done (#1707, #1719, #1704); every audit fix PR merged. G3 done (#1753), but open again as G3b. G6 (#1788). Left: the verification loop (E2E batch 3, two clean runs of every P0 flow); #1756, #1757, #1758 | engineering | E2E loop: several days |
| B. Production read-only facts | Section 3.2 queries and checks; GitHub `prod` variables; `auction-infra` prod spec contents (Q1–Q4) | **[OWNER]** | half a day |
| C. Infra | `auction-infra` additive config and secrets (P2); maintenance worker applied; account component (D1 = A) | **[OWNER]** + engineering | 2–4 days (more for account) |
| D. Decisions | D1–D4 and D35 approved. Open: D5 Shop payout deductions and D6–D9 (section 10.1) | **[OWNER]** | one meeting |

Must wait:

1. **Rehearsal** (section 6) waits for B (G3, which normalisation needs, is done). About 1 day.
2. **Full end-to-end test on test** (`docs/design/bid-auth-e2e-test-plan.md`) waits for A and C
   (same variable set as production). Its P0 flows run twice, about 8 hours of hands-on time per
   run, plus about 6 hours of P1 flows, so allow 3–4 days including the hosted-login parity audit.
3. **Owner go**, then a window booked at least a few days out to announce it (P6).
4. **Window** (section 7).

**Rough timeline, counted from the day the verification loop meets its exit criteria:** about
one week of parallel preparation; the rehearsal and the final end-to-end run in the second week;
the window early in the third week, subject to the owner's go and the sale calendar. Account
ships with Bid (D1 = A), so if `auction-infra` has no account component yet, add roughly one
week to track C. No window is chosen yet.

## 10. Open questions and decisions

### 10.1 Owner decisions

| # | Decision | Recommendation | Status on 2026-11-26 |
| --- | --- | --- | --- |
| D1 | Ship `apps/account` in the same window (A) or launch without it (B) | A. Since #1710, LAX Account is also the only place to change a verified phone number | **Approved: A** (24 Nov) |
| D2 | Email alert for unmatched disputes, or the admin queue and metric are enough | Restore the alert (#1719, alert plus payout hold) | **Approved** (#1719). Refined 26 Nov: finance staff and always the ops inbox (#1755, gate before W7) |
| D3 | Org module visible at launch (main removed the switch that hides it) | Visible if the organisation flows pass the E2E test on test; otherwise add the switch back | **Approved** as recommended (24 Nov) |
| D4 | Brevo contact sync stops at cutover | Accept; honour Zoho Campaigns unsubscribes before the next marketing send | **Approved** (24 Nov) |
| D5 | Shop payout VAT and commission treatment (audit payments P1-7): payout lines are the full VAT-inclusive price with no deductions | Keep `SHOP_CONNECT_TRANSFERS_ENABLED=false` at launch; record the treatment in `docs/design/books-go-live-and-xero-removal.md` before any transfer is switched on | Open; transfers stay off |
| D6 | First bid: today the first bid must be the starting bid plus one increment (a £55,000 start needs £56,000), while the label says "Starting bid" | Accept the starting bid as the first bid, so the label is true; otherwise rename the label | Open (product rule; not a launch blocker) |
| D7 | Withdrawing a pre-sale maximum: no bidder or staff path exists (a bidder can replace one before the lot opens, #1737) | Let the bidder withdraw before the lot opens, and staff at any time with a reason | Open (not a launch blocker) |
| D8 | Turning off two-step in LAX Account asks only for the password | Require a current code (or a backup code) as well | Open (security product rule) |
| D9 | MLRO: offer "Refund" on payers whose payment is held or blocked for AML | The MLRO's call; until decided, no refund action on held payers | Open |
| D10 | Which products account deletion asks before deleting | An explicit products setting; Bid only for now | **Decided 26 Nov** (#1756, gate before W7) |
| D11 | Shop and lax.art OIDC clients in production | Registered, but disabled | **Decided 26 Nov** (code PR in progress; gate before W8) |
| D12 | Account size; `SILENT_SSO_ENABLED` and `WEB_ORIGINS` | One extra-small instance; both settings as on test | **Decided 26 Nov** (`auction-infra#74`) |
| D13 | Sale calendar around the window | No sales for two weeks; the next sale runs through ATG | **Decided 26 Nov** |
| D14 | The window and the running LAX Auctions sale (opens 29 Nov; lots close from 13 Dec, 19:00 GMT). W1's maintenance page covers `auth.lax.bid`, so white-label bidders can't sign in with a LAX account during the window | A: book the window after the sale's lots have closed and the auction is closed in LAX Admin. **B: run it during the sale, at a quiet hour, with the white label on and a notice on the white-label site** (section 7.1) | **Decided 29 Nov: B** (replaces A, chosen 28 Nov). Conditions: sign-in works or is handed back to the platform before the window; the notice; the rehearsal (P4) first; every gate green and a go for the window itself; `ATG_WHITE_LABEL_ENABLED` stays on in W2 |
| D35 | Staff must set up an authenticator app at next sign-in; an Administrator can switch the requirement in Bid admin › Settings › Security | Launch with it on; announce in P6 | **Approved** (24 Nov); Required on test and checked end to end (26 Nov) |

### 10.2 Open questions

| # | Question | Who answers |
| --- | --- | --- |
| Q1 | Does `auction-infra` `terraform/ephemeral/prod` match what release's in-repo Terraform last applied, and which of the section 4 variables does it already set? Does `web-build/prod.env` exist for main? | Owner / infra |
| Q2 | Current values of GitHub `prod` variables: `USE_PREBUILT_IMAGES_PROD`, `PRODUCTION_MIGRATION_THROUGH`, `ATG_SYNC_ENABLED`, the onboarding and eligibility flags. | Owner |
| Q3 | Production's applied migration ledger (section 3.2, item 1) and table sizes (item 2). **Partly answered 26 Nov:** 133 ledger rows, database 38 MB; the per-row hashes are checked by the normalise dry run. | Owner |
| Q4 | **Answered 26 Nov:** `oauth_application` is empty; the clients are registered at W8 (Shop and lax.art disabled). Machine-client secrets come from #1754 and `auction-infra#74`. | — |
| Q5 | How to stop all release components on App Platform for W3: a temporary spec without services, or scaling. Can a pre-deploy Job run while services are stopped? | Owner / infra |
| Q6 | **Partly answered 26 Nov:** production runs on the rolling `:prod` tag. Still to confirm in the rehearsal: does the auth pin check in `app-platform-deploy` pass on that path? | Engineering (in rehearsal) |
| Q7 | Is an isolated app stack against the restored copy wanted, or is a database-only rehearsal plus the full test-environment end-to-end test enough? | Owner |
| Q8 | A production test account (bidder and staff) and a private test sale for the smoke checks. | Owner |
| Q9 | **Partly answered 26 Nov:** Xero tokens are plaintext (one healthy connection), so token sealing and `XERO_TOKEN_DEK_KEY` are required; client registration is required. Still open: is auth-at-rest already applied? | Engineering + rehearsal |
| Q10 | What `PRODUCTION_MIGRATION_THROUGH` should be after the cutover (`head`, or the default removed from the code). | Engineering |
| Q11 | Does a DigitalOcean PITR restore keep the same cluster and connection strings, or does it create a new cluster that the app spec must be repointed to? | Owner / infra |
| Q12 | Did production set `ATG_TIMEZONE` to anything other than `Europe/London`? If so, `0348`'s default is wrong for open ATG sales. | Owner |
| Q13 | **Answered 26 Nov:** `pg_trgm` is already installed. | — |
| Q14–Q16 | Closed by decisions D2, D3 and D4 (approved 24 Nov). | — |
| Q17 | On App Platform, which address do web's calls to the api arrive from, and is it inside `API_TRUSTED_PROXY_CIDRS`? Which range should `AUTH_TRUSTED_PROXY_CIDRS`, and web and account `TRUSTED_PROXY_CIDRS`, hold? Prove it with R-AA2 and the sign-in load journey on test. **Still open; P1.** A test-only diagnostic is in progress (26 Nov). | Owner / infra |
| Q18 | **Answered:** `auction-infra#74` health-checks auth and account on `/health/ready`. | — |
| Q19 | How should Shop payouts treat VAT and commission before Connect transfers go on (audit P1-7: payout lines are the full VAT-inclusive price)? No PR exists and none will until this is answered. | Owner, with the accountant (VAT and commission amounts, invoice treatment) and the lawyer (what the seller terms and Connect agreement allow) (D5) |
| Q20 | Closed: the round-2 P2 bundles merged (#1731, #1732). The unencrypted links in `email_outbox.vars` (N-P2-10) remain an owner retention decision. | — |
| Q21 | Is `AUTH_TRUSTED_PROXY_CIDRS` the App Platform ingress range on test as well as prod, so the no-flush sign-in journey proves what production will do? | Owner / infra |
| Q22 | Will more changes land on `release` before the window (fixes during the LAX Auctions sale)? Each one moves `APPROVED_RELEASE_HEAD` again (G3b) and needs its main pair first. | Owner |
