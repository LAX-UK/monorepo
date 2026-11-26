Verdict #1756 (deletion eligibility products): ready to merge, after auction-infra #75 is applied to test.
Verdict #1757 (OIDC disabled clients): ready to merge; two low follow-ups.

# Review of #1756 and #1757

CI: every check passes on both PRs (art-browser-gates skipped, no art change). PR bodies and
commits carry no attribution trailer.

## #1756 IDENTITY_DELETION_ELIGIBILITY_PRODUCTS

Verified:
- "art rejected" is right. apps/art has no database and no Drizzle dependency; it reads
  through shop-api (`SHOP_API_BASE_URL`). shop-api's eligibility reader
  (apps/shop-api/src/infrastructure/drizzle-deletion-eligibility.repository.ts) already counts
  original sales (`shop_original_sale`), stock holds, payouts, orders and disputes, which are
  the lax.art records. A separate `art` value would ask the same service twice.
- The Bid check is unchanged: same probe, same base URL (`IDENTITY_PRODUCT_USAGE_URL` or
  `API_INTERNAL_BASE_URL`, the latter refused if localhost in production), same apps/api
  service. Only the iteration list changed (account-deletion.service.ts:167).
- Request and purge share `askProducts`; the purge re-checks at purge time
  (identity-deletion-purge.service.ts:98), so requests made under the old behaviour are judged
  by the current list. In production no request could exist under the old behaviour, because
  shop-api was unreachable and every request was refused.
- Account UI (apps/account/src/server/domain/account-deletion.vm.ts) renders whatever products
  are returned; the verdict treats an empty list as eligible, and the service constructor
  refuses an empty list (account-deletion.service.ts:69).
- verify-auth-terraform-env.mjs:49 and :66 require the key for test and prod. auction-infra
  #75 adds `bid,shop` to test; #74 adds `bid` to prod. Test auth runs NODE_ENV=production, so
  #75 must be applied before this deploys or test auth will not start.

Findings:
1. Medium (latent, not phase 1). apps/auth/src/env.ts:374. Production refuses `shop` listed
   without `SHOP_API_INTERNAL_BASE_URL`, but accepts the reverse: Shop running (URL set) and
   `shop` not listed. Scenario: Shop launches in production, infra adds the URL but keeps
   `bid`; shop-api is never asked and the purge erases a person with an unpaid Shop order or a
   due payout. Fix: in production also refuse `SHOP_API_INTERNAL_BASE_URL` set while `shop`
   is unlisted, and add the step to the Shop launch checklist.
2. Low. env.ts:368. Production accepts `shop` alone, so Bid would not be asked. Auth always
   serves Bid, so require `bid` in the list in production.

Tests: meaningful (status, request and purge for Bid-only, fail-closed for a listed
unreachable product, empty list, env parsing). SOLID: the list is injected into the service,
not read from env inside it.

## #1757 OIDC_DISABLED_CLIENT_IDS

Verified in node_modules/better-auth 1.6.22 (dist/plugins/oidc-provider):
- authorize with a session: authorize.mjs:83 `client_disabled`.
- authorize without a session and prompt=none (silent SSO): authorize.mjs:49.
- authorize without a session and no prompt=none: redirects to sign-in first; the disabled
  check runs on return. No code is issued.
- token, authorization_code: index.mjs:524. refresh_token: index.mjs:452. Both 401.
- revoke, introspect, SSF and the account routes use `DrizzleConfidentialClientAuthenticator`
  (apps/auth/src/infrastructure/token-exchange-adapters.ts:77), which refuses a disabled row.
- No `trustedClients` are configured, so every lookup reads the database row.
- Not checked by Better Auth: /oauth2/userinfo (index.mjs:742 only checks the client exists)
  and /oauth2/endsession (harmless: it only signs out).

Accidental re-enable: a later run without the list re-enables a client only if its secret is
supplied; in production the Shop secrets do not exist, so the run stops before writing
(the plan is built before the database is opened). Safe.

Findings:
1. Low. Disabling a client that already has live tokens does not end them. Existing
   `oauth_access_token` rows stay valid at /oauth2/userinfo until expiry, JWT access tokens
   stay valid at resource servers until expiry, `oidc_rp_session` rows are not revoked and no
   back-channel logout is sent. Refresh is refused. No effect in phase 1 (the clients have
   never been enabled in production). Fix: say so in docs/runbooks/onboard-lax-platform.md
   and, if disabling a live client becomes a real operation, revoke its rp sessions and
   access tokens in the same run.
2. Low. .github/workflows/e2e-pr.yml:98 path filter lists configure-oidc-clients.ts but not
   the new packages/db/src/scripts/oidc-client-registration.ts, where the logic now lives. A
   later change to the plan alone would skip the OIDC round-trip E2E. Fix: add the file (or
   `packages/db/src/scripts/*oidc*`).
3. Follow-up, not this PR. auction-infra #74 does not set `OIDC_DISABLED_CLIENT_IDS` on the
   production migrate job, and production has no job that runs the registration. Track with
   the cutover plan (#1702).

Tests: the plan cases cover disabled without secret, kept secret, enabled missing secret,
unknown id, production subset. The issuer test proves token refusal for a code issued before
disable and for an existing refresh token. SOLID: pure planner split from database writes.
