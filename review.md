Verdict: SHIP

# Review of PR #1580: Zoho artwork pictures, required OAuth scopes and missing-scope reporting

Reviewed head `8bb36f06` against `main` (`5af55edf`). I did not change the PR branch.

## Gates (run locally on the PR head)

- `pnpm exec vitest run --maxWorkers=2` (apps/worker): 257 test files passed, 43 skipped, 1 failed. 2105 tests passed. The one failure is `src/finance/accounting/bid-refunds-books.integration.test.ts`, which needs a database URL that isn't set here. It has nothing to do with this PR and matches the PR's own note.
- `pnpm exec tsc -p tsconfig.json --noEmit` (apps/worker, after building the workspace packages): clean.
- `pnpm exec biome check .` (apps/worker): clean. `pnpm run lint:deps` and `pnpm run lint:test-mocks`: clean.

## What I checked

- **Endpoint to scope.** `ZOHO_PRODUCT_IMAGE_SCOPES` (`apps/worker/src/integrations/zoho/artwork/images/crm-product-image-gateway.ts:31-34`) is used at each call site:
  - `GET /Products/{id}?fields=Record_Image` and `GET /Products/{id}/photo` map to `ZohoCRM.modules.products.READ`. This is the module read scope Zoho documents for get-record and for downloading a record image.
  - `GET /Products/{id}/Attachments` (the list) and `GET /Products/{id}/Attachments/{id}` (the download) map to `ZohoCRM.modules.attachments.READ`, which is Zoho's attachments scope.
  - No picture endpoint is left without a scope. The mapping is checked by `crm-product-image-gateway.test.ts:286`.
- **Consistency.** I grepped the whole repo for scope lists:
  - `docs/integrations/zoho.md:29-33`, the artwork section (`:196`), `docs/runbooks/zoho-crm-phase0-prerequisites.md:70-75`, `.env.example:636` and `.env.production.example:228` all name the same picture scopes.
  - Writeback (`products.UPDATE`, optional `users.READ`) and Campaigns suppression (`ZohoCampaigns.contact.READ`) match their own feature sections.
  - The newsletter `listsubscribe` call uses a separate key (`ZOHO_CAMPAIGNS_API_KEY`), so it doesn't belong in the refresh-token list.
- **401/403 classification.** `classifyZohoAccessRefusal` (`zoho-scope-health.ts`) reads only Zoho's top-level `code`, checked with `safeRefusalCode`:
  - `OAUTH_SCOPE_MISMATCH` and `INVALID_OAUTHSCOPE` give `scope_missing`. `NO_PERMISSION` gives `no_permission`.
  - `INVALID_TOKEN`, an empty body or a non-JSON body give null, so the existing single refresh still runs (`crm-product-image-gateway.ts:174-187`, test `:306`).
  - Because the check runs before the refresh branch, a 401 scope mismatch that comes back after a refresh is still classified correctly.
  - A 403 without a known code throws `failureFor(403)`, as before.
- **Logs.** `recordRefused` logs `{ alert, scope, refusal, caller }` and a fixed message. It never logs a token, the response body or anything about a Product. The per-Product log for this case is now `debug`.
- **Status and health.** `GET /health/ready` adds `zoho.missingScopes` without changing readiness to 503. There is also a new gauge, `auction_worker_zoho_missing_scope`, registered in `createMetricsRegistry`.
- **No retry storm.** A refused scope is held for 15 minutes (`isHeld`, checked before any fetch). During the hold, calls fail without contacting Zoho or refreshing the token (test `:259`).
- **Happy path.** For a 2xx response, the only addition is a `Map` lookup in `recordGranted`. Spacing, backoff, `Retry-After` and the 401 refresh are unchanged. The body is now read as text on 401/403 instead of being cancelled, which is fine for Zoho's small error bodies.
- **Artwork import still proceeds.** `ZohoImageScopeError` extends `ZohoImageFetchError("unavailable", retryable)`.
  - A refused list returns `unavailable`. A refused download counts as `failed`, so `replaceZohoImages` is skipped and the register keeps its pictures (`zoho-image-sync.service.ts:142`).
  - The artwork record sync itself is unaffected (tests `zoho-image-sync.service.test.ts:201,212`).
- **SOLID.** Classification and scope health sit in the Zoho integration layer. The gateway gets them as an optional injected dependency, the container makes one instance per process, and the `ZohoProductImageGateway` interface is unchanged.

## Findings (none block)

1. **Low: `NO_PERMISSION` holds the whole scope.** `apps/worker/src/integrations/zoho/zoho-scope-health.ts:15` and `crm-product-image-gateway.ts:175-178`.
   - Zoho can also return `NO_PERMISSION` when the integration user can't see one particular record (sharing rules or territories), not only when its profile lacks the module.
   - If one Product is restricted, the products/attachments scope is held for 15 minutes and every other Product's pictures are skipped for that time.
   - The register keeps its pictures, so nothing is lost; the cost is only a delayed sync.
   - Possible fix: hold only on `scope_missing`, and for `no_permission` report without holding (or hold only after N distinct Products are refused).
2. **Low: missing attachments scope also blocks the record image.** `crm-product-image-gateway.ts:95-101`.
   - `listImages` throws when the attachments list is refused, so a Product's `Record_Image` (which needs only `products.READ`) isn't synced either.
   - This matches the behaviour before the PR. Returning the record image when only the attachments scope is refused would be a cheap partial improvement.
3. **Nit: gauge keeps the old label.** `zoho-scope-health.ts:100`. If a scope's refusal type changes (for example `scope_missing` to `no_permission`), the gauge series with the old `refusal` label stays at 1. `recordGranted` resets only the latest one. Zeroing the previous label in `recordRefused` would fix it.
4. **Nit: "one warning" is one per hold period.** `zoho-scope-health.ts:101`. The warning repeats once every 15 minutes while the scope is still missing, not once per process. That rate is fine, but the PR body and `docs/integrations/zoho.md:44` say "one warning".
5. **Nit: docs give the wrong metric labels.** `docs/integrations/zoho.md:44` documents `auction_worker_zoho_missing_scope{scope}`, but the labels are `{scope, refusal}`. The same line says "a call that works again clears all three", but a warning already logged can't be cleared.
6. **Nit: two classification edges aren't tested.**
   - No gateway test covers `401 INVALID_TOKEN`, then a refresh, then `401 OAUTH_SCOPE_MISMATCH` (a new token that still lacks the scope).
   - No test covers a 403 with an unknown or absent code going to `failureFor(403)` without a refresh.
   - The code handles both correctly; tests would lock that in.
7. **Residual risk (already noted in the PR).** Scope names come from Zoho's documentation and weren't checked against live Zoho. Older Zoho docs also accept the module scope (or `ZohoCRM.modules.ALL`) for attachments. Asking for both scopes, as the docs now say, is the safe choice.
