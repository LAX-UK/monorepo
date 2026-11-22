Verdict: FIX FIRST

# Review of PR #1577 — Docs: Zoho Books go-live and Xero removal plan

Reviewed: `docs/design/books-go-live-and-xero-removal.md` at PR head `e8170a82`, checked against `main` at `5af55edf` (#1575).
Line refs `plan:N` are to that file at PR head; other refs are to `main`.

The inventory (section 4) and the D1/D2/D5 parts are accurate and well sourced. The plan is built on a
test-organisation model that contradicts the decided one, and it is missing the test-data safety
controls. Those are blocking.

## Blocking

1. **Test mapping contradicts the decision: plan has two test orgs; decided is one (the Bid org) for both entities.**
   `plan:17` (D4) says there are "two separate free Books test organisations ... still to be created", and the
   plan repeats it at `plan:128-131` (B1/B2: create two orgs, `test_org: { bid, shop, lax_art }` with separate ids),
   `plan:431` (section 5: "each bound to its own test organisation"), `plan:443`/`plan:458` (separate Bid and Art test
   orgs) and `plan:495` (PR 10). The decision is that on test, Bid **and** Shop/Art both post into the existing
   empty Bid Books org `20121345788` only (a test-only mapping); production maps each entity to its own org.
   Fix: rewrite D4, 2B, section 5 and PR 10 to that mapping.

2. **The decided test mapping is impossible in today's code, and the plan has no PR to change that.**
   - `packages/accounting-zoho-books/src/adapter/org-config.ts:240-241` refuses two entities on one organisation
     (`org_configs_shared_organization`), so `ZOHO_BOOKS_ORG_CONFIG_TEST` cannot list `20121345788` for both
     `london_auction_xchange` and `london_art_exchange`.
   - `packages/accounting-zoho-books/src/adapter/destination-binding.ts:33-37` refuses a `shop`/`lax_art` binding to an
     organisation configured for another entity (`destination_binding_wrong_entity`).
   - `BOOKS_ORGANISATIONS` (`packages/accounting-zoho-books/src/adapter/organisations.ts:14`) is one compile-time
     constant for every environment. If `20121345788` is bound under `test_org` (test) and later under `live` (prod,
     after the wipe), the "a live organisation can never be configured as a test one" guarantee
     (`organisations.ts:7-9`, `destination-binding.ts:16-19`) does not hold for that org. The plan needs to say how
     the test mapping is kept to the test environment.
   Fix: add an explicit PR before PR 10. It should make a test-only entity→org override that applies only when the
   deployment is test, keep the shared-org refusal for `live`, and have tests that prove production cannot use the
   override. It should also list what sharing one org changes: one `laxReferenceField` for both products (references
   must not collide), invoice and credit-note number series (Shop `LAX-INV-` with auto-numbering off next to Bid
   numbers), contacts looked up by LAX reference across products, and one Stripe clearing account with fees and
   payouts for both. The section 5 reconciliation check (`plan:466-467`) assumes one org per entity.

3. **There is no code guard against posting test data to the Art org `20111816759` (live Square sales).**
   The plan never names this org or the risk. The only protection today is convention: `WriteGate` checks the
   *declared* `environment` of whatever is configured (`packages/accounting-zoho-books/src/adapter/write-gate.ts:48-63`),
   so a test config that lists `20111816759` as `environment: "test"` would be accepted. Fix: add a PR, placed before
   any test binding (before PR 10), that hard-refuses `20111816759` by org id in the write gate, binding parse and
   start-up unless the process is production and `live`. Add unit tests that a test deployment refuses it whatever
   the config says. Add a section 5 check that start-up on test fails when that id appears in any test setting.

4. **TEST prefix, 'Test data' reporting tag and the wipe before launch are missing.** Section 5 (`plan:429-477`)
   and the PR plan (`plan:479-511`) never require that every test record carries a `TEST` prefix and a 'Test data'
   reporting tag, and have no step to wipe the Bid org before go-live. This matters more because the test org is
   the org that goes live. Fix: add a PR that has the HTTP adapter stamp the prefix and tag on every document,
   contact and payment in `test_org` (refused otherwise, with contract tests). Add a section 5 check that every
   record in `20121345788` has both, and add a "wipe and verify empty" step as a precondition of PR 18 (count of
   tagged records = 0, accountant confirms).

5. **Section 5 checks the opposite of the decided mapping.** `plan:440` "Start-up refuses a wrong binding (... Bid id
   under Shop)": under the decision, Bid id under Shop is the intended test binding. Fix: on test, accept the Bid
   org for all products; refuse `20111816759` anywhere; refuse any non-Bid org under `test_org`.

6. **The removal steps change production, which this programme must not do.** The decision is to remove Xero
   *from test* in a reviewed PR after the proof, and nothing pushes prod. But X0 (`plan:423`) sets flags and
   revokes "on every environment", X3 (`plan:426`) takes production exports and drops the schema there, X4
   (`plan:427`) deletes the prod `TF_VAR_xero_*` lines and GitHub secrets ("Terraform plan clean on test and prod"),
   and PR 18 (`plan:503`) applies prod secrets. Fix: limit X0–X4 to the test environment and test workflows
   (`terraform-apply-test.yml`, `terraform-apply-test-dispatch.yml`, `terraform-test-up.yml`). Move every prod
   action (prod workflows `terraform-apply-prod.yml`/`terraform-plan-prod.yml` with 12 `TF_VAR_xero_*` each, prod
   secrets, prod data export) into a separately approved go-live change that is outside this plan's PRs.

## Non-blocking

- `plan:195` says 454 files / 156 tests. `git grep -il xero` on `5af55edf` gives 455 / 157. Refresh the count at merge time.
- `plan:198` says "10 migrations". 9 `.sql` files mention Xero. Name them, or say rollbacks are included.
- The plan has four removal PRs (14–17). The decision says "a reviewed PR". Splitting is fine (expand/contract), but
  say that each one is reviewed and that none merges before the section 5 proof (already in `plan:418`).
- `plan:225`, `plan:226`: `XERO_PAYMENT_BANK_ACCOUNT_CODE` and `XERO_API_WRITES_DISABLED` are not passed by any
  workflow, so for the proof window `XERO_API_WRITES_DISABLED=true` must be set in the infra repository. Say who
  sets it and how it is checked.
- `org-config.ts:227` ("the Bid organisation does not exist yet") is stale under the decision. Update it in the
  override PR.

## Confirmed correct

- D1 fresh start, no migration/cutover/rollback (`plan:14`), and retiring `books:import-shop-history` (PR 1).
- D2 Books is the only system at launch, and Shop + Bid post from day one (`plan:15`, section 3).
- D5 credit note (void only if never sent), new invoice for a late payment, refunds to source, two-person direct bank
  refunds (`plan:18`, PRs 6–8, section 5 lines 450-452).
- `create-books-accounting-adapters.ts:50` builds only `dry_run`, as the plan says. `shop-api`
  `drizzle-order-invoice-books.reader.ts:27-38` reads `xero_mode`, as the plan says. `migrate-roles.ts:594,1079-1081`,
  `in-memory-accounting-store.ts:53` and the 5 workflows with 12/6/6/6/12 `TF_VAR_xero_*` all match the inventory.
- Secrets appear by name only. No secret values or personal data are in the document. The PR is docs only.
- Sequencing otherwise holds: Books-only switch (PR 2) before the X2/X3 column drop, expand/contract for X3, and
  infra variables made optional before the `TF_VAR` lines are removed. Each listed PR ships on its own, except that
  the new override, Art-org guard and TEST-tag PRs (findings 2–4) must come before PR 10.

## Fixes after review

All fixes in commit `100d312d` on `docs/books-go-live-xero-removal` (docs only).

| Finding | Change |
| --- | --- |
| 1. Two test orgs vs one | D4 rewritten: on test `bid`, `shop`, `lax_art` all post to the existing empty Bid org `20121345788`; production maps each entity to its own org and keeps the shared-org refusal. 2B (no org created; prepare, bind, connect the one org), section 3, section 5 and PR 13 (was 10) rewritten to that mapping. |
| 2. Mapping impossible in today's code | New 2A16 and PR 11 "Test-only shared-organisation mapping": `BOOKS_TEST_DEPLOYMENT_ORGANISATIONS` read only on `APP_ENV=test`; shared-org exception in `parseOrgConfigs` and binding parse for `20121345788` on test only; production/development refuse it and never read the test table (tests); per-deployment guarantee plus "id never in both tables" test; reference prefixes, Shop `LAX-INV-` vs Bid series, contacts, one Stripe clearing account covered; stale `org-config.ts:227` comment updated in this PR. |
| 3. No guard for Art org `20111816759` | New D6, 2A15 and PR 10 (before any binding): hard refusal by id outside production `live` in `WriteGate` (constructor and `permits`), `parseOrgConfigs`, `parseBooksDestinationBinding`, start-up and the connect flow, with unit tests. Section 5 checks start-up on test fails with the id in any test setting, and that nothing reached the Art org. |
| 4. TEST prefix, tag, wipe missing | New D7, 2A17 and PR 12: adapter stamps `TEST-` prefix and `Test data` reporting tag on every `test_org` document, contact and payment, refuses unstamped writes, contract tests. Section 5 checks every record in `20121345788` carries both. New PR 21 and section 5 "Before launch": unbind test, wipe, tagged count 0 and every kind 0, accountant confirms, before the owner upgrades the org. |
| 5. Section 5 checked the opposite mapping | Set-up checks now: on test the Bid org is accepted for all products; `20111816759` refused anywhere; any non-Bid org under `test_org` refused; production cannot use the test mapping. Reconciliation check rewritten for one clearing account shared by both products. |
| 6. Removal changed production | Scope line added: programme is test only. X0–X4 limited to the test environment and the 3 test workflows; `release` held from PR 17 until the owner's go. Old PR 18 (prod go-live) and every prod action (prod workflows' `TF_VAR_xero_*`, prod secrets, prod data exports, `docker-compose.prod.yml`, `.env.production.example`) moved to new section 7, outside this plan's PRs. |
| Non-blocking: counts | 455 files / 157 tests, refresh at each removal PR. |
| Non-blocking: migrations | "9 migration `.sql` files" named (0016, 0027, 0042, 0078 + rollback, 0367 + rollback, 0368, 0369). |
| Non-blocking: one vs four removal PRs | 4.12 and section 6 say each of PRs 17–20 is reviewed, expand/contract, none merges before PR 15. |
| Non-blocking: `XERO_API_WRITES_DISABLED` | 4.2 says the owner sets it for test in the infra repository; checked in the deployed test app spec and by zero Xero calls in test logs. |
| Non-blocking: `org-config.ts:227` | Updated in PR 11. |
