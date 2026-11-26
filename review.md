Verdict: SHIP

(Recheck at 7e9a88b96 below; the first review at 9496fd80c was FIX FIRST.)


# Review of PR #1758 (fix/subject-export-products, head 9496fd80c)

The design is sound and the code is clean. One blocker: the new DB integration test fails in CI, so the new SQL in the reader has not been checked against Postgres.

## Findings, by severity

### P1: CI `test` job fails on the new DB integration test (blocker)
- `apps/auth/src/infrastructure/drizzle-data-request.integration.test.ts:209-218` inserts a `status: "ready"` row with no `objectKey`, `fileName`, `sizeBytes` or `sha256`.
- Postgres rejects it under the check constraint `subject_data_export_ready_has_file`. Run 45774801877, job 139756553810: 1 failed, 1965 passed.
- This is the only test of the new `products` array and the `not_included` filter in `drizzle-data-request.reader.ts:48-53`. Until it passes, the list count ("2 of 2") and the Shop filter exclusion are unproven against a real database.
- Fix: give the inserted row an object key, file name, size and sha256, the same way the other ready rows in this file are built.

### P2: the worker silently leaves out Shop data when Shop's address is set but `shop` is not listed
- Where: `apps/worker/src/subject-export/subject-export-settings.ts:658-681`. `subject-export.config.test.ts:773` ("ignores a Shop address when Shop is not listed") pins this behaviour.
- Scenario: an environment that runs shop-api sets `SUBJECT_EXPORT_PRODUCTS=bid`. Every copy then leaves out Shop and lax.art orders, invoices and enquiries without any warning, so the UK GDPR Art. 15 answer is incomplete.
- Account's "What's included" list follows Account's own Shop and lax.art URLs, so in that environment it still promises Shop.
- #1756 refuses this setup in production. In `NODE_ENV=production`, if `SHOP_API_INTERNAL_BASE_URL` is set then the list must include `shop`, and the list must always include `bid`. This PR enforces neither, even though the PR body says it follows the #1756 pattern.
- Fix: outside `APP_ENV=development`, refuse to start when `SHOP_API_INTERNAL_BASE_URL` is set without `shop` in the list, and when `bid` is not in the list. Change the test at line 773 to the development case only.

### P3: Account and the worker each decide which products a copy covers
- Where: `apps/account/src/server/domain/data-export.vm.ts:78-84`. Account decides from its public Shop and lax.art URLs; the worker decides from `SUBJECT_EXPORT_PRODUCTS`. Only the runbook keeps the two in step.
- Scenario: Account links to Shop but the worker is Bid-only. While a copy is being prepared, the Shop row shows "Collecting" until the copy is ready, and "Putting your file together" never appears.
- Fix (can be a follow-up):
  - Once a request exists, list the products that are in Identity's view.
  - Longer term, Identity exposes one product list. After #1756 it already holds `IDENTITY_DELETION_ELIGIBILITY_PRODUCTS`, so one setting could drive deletion, export and Account.

### P3: the contract does not require `account` in `ready.products`
- Where: `packages/identity-contracts/src/subject-export.ts:918-922`.
- Scenario: a `ready` report without `account` would store LAX Account as `not_included`.
- Fix: add `.refine((l) => l.includes("account"))`.

### P3: "Continue manually" always asks staff to gather Shop (existing behaviour, follow-up)
- Where: `apps/auth/src/services/data-request.rules.ts:319` scopes the manual request to every product.
- Scenario: in production phase 1, a delayed or failed Bid-only download that is continued by hand asks staff to gather "LAX Shop and lax.art", which does not exist there.

### Note: deploy order
- Web checks the record against `dataRequestRecordSchema` (`apps/web/src/lib/data/http/admin-data-requests.reader.ts:65`). An older web build with a newer auth build would fail to parse a record with a `not_included` step.
- Both deploy from the same commit, and the state only appears once a new worker reports `products`, so the risk is short-lived. Deploy web together with auth or before it.

## Questions checked
1. **UK GDPR.** A Bid-only copy keeps every Account category (profile, contact, addresses, sign-in and security including sessions and devices, consents, requests). It also keeps every Bid category: bidder profile, registrations, bids including maximums, purchases, collections, invoices, payments, consignments, messages, watchlist, notifications, marketing, verification (KYC) and organisations. AML screening is left out on purpose, under section 1b of the approved design. The assembler skips only products with no source, so nothing from Account or Bid is dropped. The risk is the Shop case in P2.
2. **Back-compat.**
   - Old worker with new auth: no `products` field means every product is done. Covered by a test.
   - New worker with old auth: the schema is not `.strict()`, so `products` is dropped and every product is marked done. Harmless.
   - `product_progress` is jsonb with no check on its values, and `progressOf` passes unknown values through, so no migration is needed.
3. **Fail-fast.** The worker uses `APP_ENV` for its other deployed-environment checks. auction-infra sets `APP_ENV=test` on the test worker (`terraform/ephemeral/test/main.tf:755`) and `production` on the prod worker (`prod/main.tf:408`). If `APP_ENV` were missing, the worker would fall back to the both-products default, which needs `SHOP_API_INTERNAL_BASE_URL`, so it would still refuse to start. Safe, and the difference from #1756 (`NODE_ENV`) is justified.
4. **UI.** Uses the staff-ui tokens `bg-staff-neutral-bg` and `text-staff-neutral-fg` and the kit's `Minus` icon. It reuses the StepMark pattern, the copy is in sentence case, and the screen-reader label is set. It reads well in light, dark and at 375 px.
5. **Tests.** Worker 123, auth services 673, web data-requests 196 and account 43 all pass locally. The DB test fails in CI (P1). Several CI jobs were still pending at review time.

## Design mismatches
- The record shows 3 product rows, but the header says "Products Account, Bid" and the card says "2 of 2 done". In the approved design, a manual record lists only the products in scope. Either drop the row, or keep it and say "2 of 2 done · 1 not included". The row is useful as evidence of what the copy did and did not cover.
- A screen reader hears "Not included" and then "Not included in this copy". The Retrying row already does the same, so this is minor.
- Account's "What's included" and progress list match the approved wireframes A and C, minus Shop.

## Screenshots
Rendered from the PR components with the compiled app CSS. Fonts fall back to system fonts.
`/private/tmp/claude-502/-Users-mahmoudamr-development-thelax-auction/1b6e8754-a055-4008-9c4d-3c3679952155/scratchpad/shots1758/`
- staff-1440-light.png, staff-1440-dark.png, staff-375-light.png, staff-375-dark.png
- account-a-{1440,375}-{light,dark}.png (ready to request, Bid-only)
- account-c-{1440,375}-{light,dark}.png (preparing, Bid-only)

## Recheck at 7e9a88b96

I checked each fix in the code and in the CI logs.

- **P1 fixed.** `fb34ec225` gives the ready row an object key, file name, size and sha256. The `test` job in run 45776749859 ran at head 7e9a88b96: `drizzle-data-request.integration.test.ts` passed 7 of 7, and auth as a whole passed 1970 with 7 skipped (Redis only). All 42 checks pass and 1 is skipped.
- **P2 fixed.** `subject-export-settings.ts` refuses to start outside development when the list leaves out `bid`, or when `SHOP_API_INTERNAL_BASE_URL` is set but `shop` is not listed. The tests for both refusals, and for `bid,shop`, are in `subject-export.config.test.ts`. A developer machine still ignores the Shop address.
- **Contract fixed.** A shared `subjectExportCoveredProductsSchema` now requires `account`, and it is used on delayed, ready and failed. The worker sends the products that have a source.
- **Deploy order is safe.**
  - New worker with old auth: the progress schemas are not strict, so `products` is dropped and behaviour is as before.
  - Old worker with new auth: `withCoverage(progress, undefined)` changes nothing, and a ready report with no list marks every product done.
  - Marking a product `not_included` while the copy is delayed is safe. Account's view filters it out, and the next product report only changes the product it names.
- **Continue manually fixed.** `planContinue` lists only the covered products (`data-request.rules.ts:304-324`), and a test covers it.
- **File facts.** `data-request.views.ts:135` shows file facts only once `readyAt` is set, so a download that was never built shows "Not built yet". This is right.
- **The count now matches the rows:** "2 of 2 done · 1 not included". Re-shot at 1440 light and dark and at 375; it fits on one line at 375.

**Still open (P3, follow-up):** Account still decides which products are covered from its own Shop and lax.art URLs. One product list for both is a follow-up.

**Minor, not from this PR:** "Available until 5 Nov, 14:06" in The file card uses a shorter date style than the timeline's "Thu 29 Oct, 14:05 GMT".

Screenshots: `/private/tmp/claude-502/-Users-mahmoudamr-development-thelax-auction/1b6e8754-a055-4008-9c4d-3c3679952155/scratchpad/shots1758/v2/staff-{1440,375}-{light,dark}.png`
