# Shop V1 phase gates

Phased delivery uses feature flags on `shop-api` (and related deployables). Do not enable a phase in production until its gate checklist passes.

## Flags

| Flag | Phase | Effect |
| --- | --- | --- |
| `SHOP_PORTAL_OWNERSHIP_ENABLED` | 1 | `/v1/me/editions`, sale authority |
| `SHOP_ADMIN_ENABLED` | 1 | `/admin/v1/*` staff routes (UI deferred; use ops CLI) |
| `SHOP_PAYOUTS_ENABLED` | 2 | Production, fulfilment, refunds admin routes; payout-eligibility scheduler; portal payouts/documents |
| `SHOP_ADMIN_FINANCE_MAX_AUTH_AGE_SECONDS` | 1+ | Max age of OIDC `auth_time` for refund, fee approve, and mark-paid (default 900) |
| `SHOP_THIRD_PARTY_ENABLED` | 3 | Holds, third-party sales, fees; broker assignment enforcement |
| `SHOP_ORIGINALS_ENABLED` | 4 | Original sale admin workflow |
| `SHOP_MERCHANDISE_ENABLED` | 4 | Merchandise catalogue, basket/checkout for variants, admin stock adjust |
| `SHOP_GALLERY_SALES_ENABLED` | after 4 | Gallery print sales: "Sold by LAX in the gallery" in LAX Admin's "Record a sale made outside the shop" dialog (on the Third-party sales page, so `SHOP_THIRD_PARTY_ENABLED` too) and `/admin/v1/gallery-sales*` (404 while off). Needs `order.write`. **Books:** a gallery sale is paid at the gallery, not through Stripe, so the accounting projection holds every gallery order and its refunds (`line_awaiting_accountant`, "paid in the gallery, not through Stripe") and never books them into Stripe clearing. They wait in Finance › Accounting until finance names the account for gallery payments and engineering books it on that written answer; do not release them by hand before then. Refunds of a gallery sale are paid at the gallery and recorded as settled outside LAX with their method and reference; none goes to Stripe |
| `SHOP_FRAMING_ENABLED` | after 4 | Framing options on edition pages and in the basket (shop-api and the storefront). Keep off until orders price framing: checkout refuses a basket holding a framed print |
| `SHOP_ZOHO_CATALOGUE_SYNC_ENABLED` (worker) | 1 | `shop.artwork.created` → Zoho Products |

## Phase 1 deploy (migrations)

Apply **`0182` through `0194`** together before enabling Phase 1 flags. Migration **`0191`** installs a sync trigger that keeps legacy `shop_edition.status` aligned with `listing_status` / `custody_status` during rolling deploys; **dropping the legacy column is a separate contract release** (see below). **`0193`** data changes are irreversible (rollback is index-only), backfills LAX `owner_party_id`, reconciles sale-authority grants to authorised edition counts, and fails closed on duplicate or missing LAX parties. **`0194`** adds price CHECK constraints and LAX-seller payout cancellation (no owner backfill).

### Pre-deploy: old-schema preflight (Shop DB)

Run on the target Shop database **before** applying the Phase 1 migration chain on environments that may predate two-axis editions:

```sql
-- Required new columns must not already be half-applied without the migration journal entry.
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'shop_edition'
  AND column_name IN ('listing_status', 'custody_status', 'status')
ORDER BY column_name;

-- Expect legacy `status` plus new axes after 0182; after 0191 trigger, legacy `status` may still exist until column drop.
SELECT EXISTS (
  SELECT 1
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'shop_edition_sync_legacy_status'
) AS legacy_sync_trigger_present;
```

If `listing_status` / `custody_status` are missing while `status` remains the only lifecycle column, stop and apply **`0182`** (and the rest of the chain) from a known migration baseline — do not enable Phase 1 flags on a pre–two-axis schema.

### Legacy `shop_edition.status` column drop (contract release)

Do **not** drop `shop_edition.status` in the same release as the first two-axis cutover. Sequence:

1. Deploy monorepo + migrations through **`0191`** (sync trigger) with all Shop runtimes reading/writing **`listing_status` / `custody_status`** only.
2. Confirm no remaining readers/writers depend on legacy `status` (grep deployables and reporting).
3. Ship a follow-up migration that drops `status` and the sync trigger once production has been stable on two-axis only.

Until step 3 ships, rollback of **`0191`** is trigger-only; data on the new axes remains authoritative.

### Pre-deploy: artist editions de-authorised by 0193

Run before production deploy; grant authority for rows that should remain listed:

```sql
SELECT e.artwork_id, e.owner_party_id, COUNT(*) AS authorised_editions
FROM shop_edition e
WHERE e.listing_status = 'authorised'
  AND e.owner_party_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM shop_sale_authority_grant g
    WHERE g.artwork_id = e.artwork_id AND g.owner_party_id = e.owner_party_id
  )
GROUP BY e.artwork_id, e.owner_party_id;
```

Then on shop-api (local dev uses `tsx`; production image uses built CLI under `dist/scripts/`):

- Dev: `pnpm --filter @auction/shop-api sale-authority grant --operator ops:<you> --request-id …`
- Prod container: `node dist/scripts/sale-authority.js grant --operator ops:<you> …`

### Phase 1 ops

- Staff: `apps/shop-admin` **Staff** page (grant/revoke) or CLI `pnpm --filter @auction/shop-api staff:grant --subject <id> --role catalogue_editor` (prod: `node dist/scripts/staff-grant.js …`)
- Sale authority: admin **Requests** approve/decline UI or `pnpm --filter @auction/shop-api sale-authority list-pending` / `grant …` (prod: `node dist/scripts/sale-authority.js …`)
- Artist portal login: admin **Artists → detail** link/unlink by email (audited, idempotent; see **D33**). Requires migration **0203**.
- Catalogue seed (non-prod or `--force`): `pnpm --filter @auction/shop-api seed:catalogue` (prod: `node dist/scripts/seed-catalogue.js …`)

## Phase 1 Zoho catalogue

- Worker: set `SHOP_ZOHO_CATALOGUE_SYNC_ENABLED=true` when sandbox/production CRM has `Products` fields (`Product_Code`, `LAX_Shop_Artwork_Id`, `LAX_Eligible_For_Editions`).
- `shop.artwork.created` deliveries upsert Products; failures retry via CRM delivery ledger.

## Phase 2 gate (sell, deliver, get paid)

- Migrations `0186`–`0188` and **`0193`** applied (0193 backfills paid-order fulfilment, LAX grants, hold uniqueness, cancels LAX-seller payout rows).
- Contract tests `migration-0186-contract.test.ts`, `migration-0193-contract.test.ts`, `migration-0194-contract.test.ts` green.
- Legal/config: cancellation period policy loaded (not hard-coded); until then APIs return `shop.policy_not_configured`.
- Stripe restricted key extended per [shop-stripe-setup.md](./shop-stripe-setup.md) (Phase 2 scopes).
- Acceptance test **#4** scripted (direct sale → production → fulfilment → cancellation → manual payout) — E2E not fully automated yet.

## Phase 3 gate (operations)

- Migration `0189` applied; broker assignments populated for production brokers.
- Reconciliation job: `apps/worker/src/jobs/shop-stock-reconciliation.job.ts` registered daily via `shop-stock-reconciliation` queue (compare logic still a skeleton until Zoho projection wiring).
- Acceptance tests **#3** (hold) and **#5** (third-party gross/fees/net).

## Phase 4 gate (originals + merchandise)

- Migrations `0190`–`0191` applied with the rest of the Phase 1 chain (`0182`–`0194`); post-audit **`0202`** (pending sale-authority request uniqueness), **`0203`** (artist identity subject), **`0204`** (`shop_product_variant` `reserved <= on_hand` CHECK).
- Shop-api integration gate (no skips): `node scripts/ci/run-shop-v1-postgres-integration.mjs` with Postgres 16 and `MIGRATION_TEST_DATABASE_URL` + `DATABASE_URL_SHOP` set (see CI job `shop-v1-postgres-integration`).
- A signed-in person's enquiry about an original (`shop.artwork.interest_registered` with `intent=enquiry`) creates or updates a Zoho **Lead**, not a Deal, once the event is in `ZOHO_CRM_ENABLED_EVENT_TYPES`. Staff convert the Lead by hand. No stage variable applies. The worker role reads the enquiry through column grants on `shop_artwork` and `shop_artwork_interest` (`pnpm --filter @auction/db db:roles`).
- Acceptance tests **#6** (original sale) and merchandise smoke.

## Phase 1 enable blockers (test / staging)

Do not enable Phase 1 portal or run portal acceptance until all of the following hold:

| Blocker | Check |
| --- | --- |
| Migrations | **`0182`–`0194`** applied on the Shop database (preflight SQL above on legacy DBs) |
| Identity | **`auth`** healthy and OIDC clients configured (`lax-shop-web`) **before** rolling **`shop-api`** / **`shop-identity`** / **`shop`** |
| Portal flag parity | `SHOP_PORTAL_OWNERSHIP_ENABLED=true` on **`shop-api`** and on the **`shop`** storefront (account hub links and `/account/editions` BFF routes) |
| Acceptance creds | `IDENTITY_ACCEPTANCE_EMAIL` / `IDENTITY_ACCEPTANCE_PASSWORD` (or local `SHOP_OIDC_TEST_*`) for `e2e/shop-v1-phase1.spec.ts` |
| Sale authority | Rows that must stay listed have matching `shop_sale_authority_grant` after **`0193`** (see pre-deploy SQL) |
| Ops alerts | `SHOP_OPS_ALERT_EMAIL` on **`shop-api`** when enquiry / dead-letter alerts are required |

Deploy order on test: merge infra Terraform shop flags → migrate on deploy → **`auth`** ready → **`shop-api`** → **`shop-identity`** → **`shop`** storefront → run **Shop staging acceptance** with matching `shop_sha`, **`shop_api_sha`**, and identity release SHAs from `/health/ready`.

**Identity closure (historical):** split-era lax-identity sync is retired; Auth ships from this monorepo (`apps/auth`) and test deploys pin `lax-test-auth` via App deploy test.

## Phase 2–4 remediation gates (post-remediation sign-off)

Use this checklist after the Phase 2–4 remediation workstreams land. All items must pass before enabling the corresponding flags on test, then production.

| Gate | Check |
| --- | --- |
| Migrations | **`0195`–`0201`** applied on Shop DB; contract tests `migration-0195-0198-contract.test.ts` (and journal entries for 0199–0201) green in CI |
| Feature flags | With `SHOP_ADMIN_ENABLED=true`, Phase 2–4 admin routes return **404** when `SHOP_PAYOUTS_ENABLED`, `SHOP_THIRD_PARTY_ENABLED`, `SHOP_ORIGINALS_ENABLED`, and `SHOP_MERCHANDISE_ENABLED` are false (`phase-flags.routes.test.ts`) |
| Refund webhooks | `parseStripeRefundEvent` accepts `refund.created` with `metadata.shop_refund_id`; `complete-refund.handler` unit tests cover metadata match and succeeded-only order status |
| Refund submission | Pending refund outbox submits via scheduler; terminal failures emit `shop_refund_submit_terminal_failure` (see [shop-phase2-4-alerts.md](./shop-phase2-4-alerts.md)) |
| Admin idempotency | Mutating admin commands use `shop_admin_command` replay/conflict semantics (`with-admin-idempotency.ts`) |
| Security review | [shop-phase2-4-security-review.md](../engineering/shop-phase2-4-security-review.md) reviewed; residual risks accepted or tracked |
| Staging acceptance | Run **Shop staging acceptance** twice consecutively with the same deployed `shop_api_sha` / `shop_sha` and **acceptance tests #3–#6 green on both runs** (hold, direct sale payout path, third-party fees, original sale, merchandise smoke) before enabling Phase 2–4 flags on test |

Phase 2 enables `SHOP_PAYOUTS_ENABLED` only after its row passes. Phase 3 adds `SHOP_THIRD_PARTY_ENABLED`; Phase 4 adds `SHOP_ORIGINALS_ENABLED` and `SHOP_MERCHANDISE_ENABLED` on shop-api and the storefront.

## Phase 2+ gate blockers

Enable staff-operations flags on test **one at a time** (payouts → third-party → originals + merchandise). After each flip, deploy and run **Shop staging acceptance** twice with `seed_catalogue=true`; roll back the flag on any failure.

### Resolved (evidence on `main`)

| Item | Evidence |
| --- | --- |
| Hold release IDOR | `drizzle-stock-hold.writer.ts` broker party check + admin override path |
| Refund cumulative validation | `request-refund.handler.ts` + `shop-phase2-4.integration.test.ts` |
| Payout eligibility row lock | `run-payout-eligibility.handler.ts` `for ("update", { skipLocked: true })` |
| DB uniqueness (third-party, original, merch basket) | migration `0199_shop_phase_uniqueness.sql` |
| `lax-shop-admin` OIDC client | `packages/identity-contracts/src/clients.ts` (`shop.admin`, shop-admin redirect URIs only) |
| Storefront merchandise runtime flag | `apps/shop/src/app/merchandise/page.tsx` `force-dynamic` + `shop-runtime-flags.ts` |
| Stock reconciliation registration | **Open** — skeleton job exists; not registered until real reconciliation ships |
| Staff operations acceptance #3–#6 | `seed:acceptance-staff-operations`, `apps/shop-admin/e2e/*`, `apps/shop/e2e/merchandise.spec.ts`, [shop-staging-acceptance.yml](../../.github/workflows/shop-staging-acceptance.yml) |

### Open — test-accepted with documented production follow-up

| Item | Test stance | Production follow-up |
| --- | --- | --- |
| Real cancellation / VAT / fulfilment prices | TEST placeholders on test `shop-api` only (see **Test environment configuration** below) | Legal, accountant, operations |
| `isPersonalisedGoods` column | defaults `false` | Catalogue schema + legal exemption config |
| Zoho order financials | stub path; an original enquiry creates a Lead, not a Deal | Wire `crm-shop-record-sync-handler` financials |
| Customer dispatch/refund emails | partial wiring | Wire remaining templates |
| `apps/shop-admin` screens | Operational MVP (lists, detail, forms); gaps: settings page, audit log UI, disputes UI, full catalogue editor | Harden UX and remaining screens per phase gates |
| Payout ledger nullable `order_line_id` | non-order sources tracked | Confirm accounting before prod payouts |
| Portal no-party edge cases | monitor on test enable | UX polish before prod |

## CI

- Staging: [shop-staging-acceptance.yml](../../.github/workflows/shop-staging-acceptance.yml). Tier 1 on every deploy (`seed_catalogue=false`): health pin, auth contracts, portal smoke. Full matrix with `seed_catalogue=true`: catalogue seeds, portal/commerce fixtures, guest basket, filters, POA interest, desktop + mobile a11y, Stripe redirect smoke + webhook paid-order rehearsal on `acceptance-stripe-print`, **staff-operations** seed + `apps/shop-admin` Playwright + `apps/shop/e2e/merchandise.spec.ts`, and strict Playwright skip audit (feature-off skips allowed).
- PR Postgres smoke: [ci.yml](../../.github/workflows/ci.yml) job **`shop-v1-phase-smoke`** (four parallel parts: `contracts` = shop-domain + migration contract tests, `integration` = shop-api Postgres integration, `admin-routes` = shop-api admin route tests (phase flags on), `shop-build` = shop build) when Shop-related paths change.
- PR browser gates: [e2e-pr.yml](../../.github/workflows/e2e-pr.yml) (Shop buyer flow + phase 1 portal smoke with portal flag on shop-api and storefront).

## Test environment deploy sequence (Phase 1)

1. Merge [auction-infra](https://github.com/LAX-UK/auction-infra) shop flag Terraform (maps `SHOP_*_ENABLED` and `SHOP_OPS_ALERT_EMAIL` on test `shop-api`).
2. On the monorepo **test** environment, confirm repo variables: `AUTO_DEPLOY_SHOP_TEST=true`, `USE_PREBUILT_IMAGES_TEST=true`, `APP_DEPLOY_SOURCE_TEST=image`, `SHOP_PORTAL_OWNERSHIP_ENABLED=true` (Phase 2–4 shop flags stay `false` until their gates). Confirm secrets: `OPS_ALERT_EMAIL`, `IDENTITY_ACCEPTANCE_EMAIL`, `IDENTITY_ACCEPTANCE_PASSWORD`.
3. Merge the Phase 1 monorepo PR; run **App deploy test** on that commit (immutable Shop path applies migrations **0182–0194** and rolls shop-api / shop / shop-identity). Or dispatch with `deploy_shop=true` when forcing a Shop cutover.
4. Run **Shop staging acceptance** twice consecutively with the same deployed 40-char `shop_sha` from `/health/ready` and `seed_catalogue=true` (disposable staging only). Retain workflow artifacts (Playwright HTML report + traces). **App deploy test** tier 1 (`seed_catalogue=false`) only checks portal routes load without error notices; populated `Vessel Study` rows require `seed_catalogue=true` and portal seed.

**Dispatch rule:** `shop_sha` must equal the live `/health/ready` `release` on test (storefront, shop-identity, and shop-api when pinned). Use `monorepo_ref` only when acceptance scripts or Playwright specs on `main` are ahead of the deployed commit (tooling-only fixes); otherwise checkout follows `shop_sha` and the workflow YAML on `main`.
5. Do not declare Phase 1 ready on test until both acceptance runs are green with zero failures and zero unexpected skips, release SHA matches `/health/ready`, and Stripe confirmation + paid order are proven in the seeded run.

**Phase 1 seeded acceptance evidence (test, deploy pin `01a985fc`):**

| Run | Workflow | Result | Notes |
| --- | --- | --- | --- |
| [37214910907](https://github.com/LAX-UK/monorepo/actions/runs/37214910907) | `shop-staging-acceptance` | Failed | Stripe e2e: checkout did not reach Stripe (Playwright retries left basket in a bad state). |
| [37215519006](https://github.com/LAX-UK/monorepo/actions/runs/37215519006) | `shop-staging-acceptance` | Failed | Stripe e2e: native form submit to `/checkout?country=GB` before React hydration on pinned storefront. |
| [37215970686](https://github.com/LAX-UK/monorepo/actions/runs/37215970686) | `shop-staging-acceptance` | Failed | Same root cause; fix in [PR #437](https://github.com/LAX-UK/monorepo/pull/437) (`checkout-form` `type="button"` + e2e waits). |

**Stripe on seeded acceptance:** browser smoke asserts redirect to `checkout.stripe.com`; `pnpm --filter @auction/shop-api rehearse:staging-stripe-webhook` posts a signed `checkout.session.completed` for the acceptance buyer subject and asserts the order is `paid`; `e2e/paid-order.spec.ts` asserts the buyer sees the order on confirmation and `/account/orders`. Full 4242 card entry on Hosted Checkout remains a **manual** test-env check (Stripe’s page is unreliable in headless CI).

**OIDC `lax-shop-admin` secret:** predeploy reads Terraform output `oidc_shop_admin_client_secret` (fallback GitHub secret only when output is missing). Keep a single source after Terraform apply.

**Seeded acceptance (pre-merge validation, deploy pin `f82f8e797`, `monorepo_ref=fix/staff-ops-harbor-reset`):**

| Run | Result | Notes |
| --- | --- | --- |
| [37304753342](https://github.com/LAX-UK/monorepo/actions/runs/37304753342) | Green | Full tier 2 incl. `paid-order.spec.ts`. |
| [37305667602](https://github.com/LAX-UK/monorepo/actions/runs/37305667602) | Green | Second consecutive validation run. |

**Seeded acceptance (live `/health/ready` pin `dee2d794` after #444 + deploy [37316817185](https://github.com/LAX-UK/monorepo/actions/runs/37316817185)):**

| Run | Result | Notes |
| --- | --- | --- |
| [37323230356](https://github.com/LAX-UK/monorepo/actions/runs/37323230356) | Green | `seed_catalogue=true`; staff-ops skipped (`test-shop-admin.lax.bid` DNS missing). |
| [37323260748](https://github.com/LAX-UK/monorepo/actions/runs/37323260748) | Green | Second consecutive run on live SHA. |

**Seeded acceptance (live pin `edf9da24`, shop-admin live; validation via `monorepo_ref=fix/shop-admin-staff-sign-in-e2e`):**

| Run | Result | Notes |
| --- | --- | --- |
| [37347381467](https://github.com/LAX-UK/monorepo/actions/runs/37347381467) | Failed | Staff shop-admin specs skipped as expected; **`merchandise.spec.ts`** failed (cap not visible with `SHOP_MERCHANDISE_ENABLED` off). |
| [37348440470](https://github.com/LAX-UK/monorepo/actions/runs/37348440470) | Failed | Same merchandise failure. |

**Live pin after [#448](https://github.com/LAX-UK/monorepo/pull/448):** deploy [37351548933](https://github.com/LAX-UK/monorepo/actions/runs/37351548933) → **`51fdc38bf`** on `/health/ready`.

**Staff-ops gate (pin `51fdc38bf`, `monorepo_ref=fix/merchandise-staff-ops-gate`, [#449](https://github.com/LAX-UK/monorepo/pull/449)):**

| Run | Result | Notes |
| --- | --- | --- |
| [37362704069](https://github.com/LAX-UK/monorepo/actions/runs/37362704069) | Green | Merchandise + staff specs skip with flags off; skip audit passes. |
| [37364124249](https://github.com/LAX-UK/monorepo/actions/runs/37364124249) | Green | Second consecutive gate run. |

**Staff silver TOTP (test acceptance):** when `POST /api/auth/two-factor/enable` returns 5xx, CI provision bootstraps `two_factor` with Better Auth `symmetricEncrypt(BETTER_AUTH_SECRET)` then DEK seal (`AUTH_DEK_KEY`), exports `SHOP_ACCEPTANCE_PROVISIONED_TOTP_SECRET` to `GITHUB_ENV` for the same job, and attempts `gh secret set` on the **test** environment. Dispatch **Shop staging acceptance** from a ref whose workflow passes `AUTH_DEK_KEY` and `BETTER_AUTH_SECRET` (merge [#451](https://github.com/LAX-UK/monorepo/pull/451) or `--ref fix/staff-acceptance-totp-reconcile-v2`); `monorepo_ref` alone does not change the workflow file on `main`.

**Next:** merge staff TOTP + platform push; 2× seeded acceptance per flag flip (payouts → third-party → originals + merchandise); record run IDs below.

### Flag flip procedure (requires human approval)

GitHub environment variables and Terraform on **auction-infra** are the only production/test levers for `SHOP_*_ENABLED`. Agents and CI **must not** change GitHub vars or run Terraform apply without explicit operator approval.

1. Confirm the gate row for the target phase is green (migrations, contract tests, acceptance).
2. Operator updates Terraform test/prod shop-api env (or the documented GitHub var mirror) **one flag at a time**: `SHOP_PAYOUTS_ENABLED` → `SHOP_THIRD_PARTY_ENABLED` → `SHOP_ORIGINALS_ENABLED` + `SHOP_MERCHANDISE_ENABLED`.
3. Deploy shop-api, then shop-identity + storefronts; pin SHAs from `/health/ready`.
4. Run **Shop staging acceptance** twice with `seed_catalogue=true`; roll back the flag on any failure.
5. Local/CI reference values (no secret writes): `pnpm --filter @auction/shop-api exec tsx src/scripts/print-test-policy-env.ts`

**LAX Art Connect with `SHOP_PAYOUTS_ENABLED` (D38):**

1. Set `STRIPE_SHOP_PUBLISHABLE_KEY` and `STRIPE_SHOP_CONNECT_PLATFORM_KEY` (`lax_art` on test via the London Art Test sandbox and in production; production boot fails otherwise).
2. In the Stripe dashboard of that platform, add a **Connect** webhook endpoint `https://<shop-api>/webhooks/stripe/connect` listening to `account.updated`; store its signing secret as `STRIPE_SHOP_CONNECT_WEBHOOK_SECRET`.
3. Leave `SHOP_CONNECT_TRANSFERS_ENABLED=false` until one payee completes onboarding on test and shows **Ready** on `/account/payouts`; then enable it and confirm a `due` payout becomes `paid` with a `tr_…` reference.
4. Switching Stripe accounts means switching keys, both webhook secrets and `STRIPE_SHOP_CONNECT_PLATFORM_KEY` together. Rows from the earlier Bid-sandbox phase stay keyed `bid_sandbox` and are never reused; payees onboard again on the new platform.

**Infra follow-ups (test):**

| Item | PR / action |
| --- | --- |
| OIDC shop-admin secret TF output | [auction-infra #30](https://github.com/LAX-UK/auction-infra/pull/30) → merge → **Terraform apply test** |
| `SHOP_ADMIN_ENABLED=true` on monorepo **test** environment | GitHub var → **Terraform apply test** (shop-admin DNS + shop-api flag) |
| Identity closure sync for #444 | [lax-identity #33](https://github.com/LAX-UK/lax-identity/pull/33) merge → re-run monorepo CI |
| Staff acceptance secrets | `SHOP_ADMIN_ACCEPTANCE_PASSWORD` (required); optional `SHOP_ADMIN_ACCEPTANCE_EMAIL` + `TOTP_SECRET` (email defaults from `IDENTITY_ACCEPTANCE_EMAIL` via `resolve-shop-admin-acceptance-email.mjs`; provision runs in acceptance when shop-admin is live) |
| Persistent DNS (shop-admin CNAME) | **Terraform apply test (manual)** `layer=persistent`, confirmation `APPLY-TEST`, after [auction-infra #31](https://github.com/LAX-UK/auction-infra/pull/31) |

**Monorepo wiring (2026-10-12):** `TF_VAR_stripe_shop_connect_webhook_secret`, `TF_VAR_shop_connect_transfers_enabled`, and `TF_VAR_art_image_tag` are passed from [terraform-test-up.yml](../../.github/workflows/terraform-test-up.yml), [terraform-apply-test.yml](../../.github/workflows/terraform-apply-test.yml), and [terraform-apply-test-dispatch.yml](../../.github/workflows/terraform-apply-test-dispatch.yml). Shop Connect unsigned webhook probe: `POST https://test-shop.lax.bid/webhooks/stripe/connect` → **400** (route live).

**lax.art test deploy:** merge and apply [auction-infra](https://github.com/LAX-UK/auction-infra) `feat/test-art-lax-bid-infra` (persistent `test-art` CNAME + ephemeral `art` / `art-identity`), build `lax-test-art`, then deploy monorepo with `art_sha`. Until DNS resolves, skip lax.art live QA and originals E2E.

**Sentry (2026-10-12):** [test unresolved issues](https://lax-bid.sentry.io/issues/?query=is%3Aunresolved+environment%3Atest) are mostly worker cron 504s, DB admin disconnects, and auth hardening noise — not shop-api storefront regressions. Triage before live QA sign-off.

## Test environment configuration (staff operations)

Terraform on test (**auction-infra**) is the single source of truth for flags and policy placeholders. CI reads enabled features from `GET /admin/v1/session` via the shop-admin BFF (`/api/admin/session`); workflow env must not duplicate flag values.

| Component | Host / wiring |
| --- | --- |
| Shop storefront | `https://test-shop.lax.bid` |
| Shop admin BFF | `https://test-shop-admin.lax.bid` (`apps/shop-admin`, OIDC `lax-shop-admin`) |
| Shop API (internal) | App Platform service `shop-api`; `SHOP_ADMIN_ENABLED=true` on test |

**shop-api test placeholders** (comment each as TEST in Terraform):

- `SHOP_VAT_STANDARD_RATE_BP=2000`
- `SHOP_CANCELLATION_DAYS_AFTER_POSSESSION=0`
- `SHOP_PERSONALISED_GOODS_CANCELLATION_EXEMPT=false`
- `SHOP_OPS_ALERT_EMAIL`, `SHOP_OPS_FINANCE_CLI_ENABLED=true`

**shop-admin env:** `OIDC_CLIENT_SECRET_LAX_SHOP_ADMIN`, `REDIS_URL`, internal `SHOP_API_BASE_URL`, `SHOP_ADMIN_SESSION_ENCRYPTION_KEY`, public origin.

**GitHub test environment secrets:**

- `SHOP_ADMIN_ACCEPTANCE_EMAIL`, `SHOP_ADMIN_ACCEPTANCE_PASSWORD`; `SHOP_ADMIN_ACCEPTANCE_TOTP_SECRET` (optional if provision bootstrap + persist succeeds; required for stable reruns without provision write)
- Phase 1 buyer acceptance continues to use `IDENTITY_ACCEPTANCE_EMAIL` / `IDENTITY_ACCEPTANCE_PASSWORD`

**Identity:** sync `packages/identity-contracts` closure to [lax-identity](https://github.com/LAX-UK/lax-identity), merge, then run `configure-oidc-clients` on test so `lax-shop-admin` redirect URIs match shop-admin only.

**Staff-operations rollout run IDs** (record after two green seeded runs per flag flip):

| Step | Flag(s) | Acceptance run IDs |
| --- | --- | --- |
| Connect transfers (Phase 2) | `SHOP_CONNECT_TRANSFERS_ENABLED` (after payee **Ready** + dedicated Connect webhook secret applied) | _pending_ |
| Payouts | `SHOP_PAYOUTS_ENABLED` | _pending_ |
| Third-party | `SHOP_THIRD_PARTY_ENABLED` | _pending_ |
| Originals + merchandise | `SHOP_ORIGINALS_ENABLED`, `SHOP_MERCHANDISE_ENABLED` | _pending_ |

After [auction-infra #29](https://github.com/LAX-UK/auction-infra/pull/29) is applied, flip each flag via the monorepo **test** environment variable (wired to `TF_VAR_*` in [terraform-apply-test.yml](../../.github/workflows/terraform-apply-test.yml)), run **Terraform apply test**, deploy Shop if needed, then two seeded acceptance runs before the next flag.
