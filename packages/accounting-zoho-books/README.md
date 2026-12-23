# @auction/accounting-zoho-books

The Zoho Books HTTP client and the Books adapter for the Xero → Zoho Books move. The client sends
requests and says, in typed errors, what happened. The adapter (`src/adapter`) implements the
`@auction/accounting-domain` ports on top of it. At runtime the worker uses only the rehearsal adapter
(`createBooksAccountingAdapters` in `@auction/finance-runtime`); the HTTP client and the writing adapter are
not wired yet, and no test touches the network.

Depends on `@auction/accounting-domain` (outcome types) and `@auction/identity-contracts` (the token
envelope). `lint:layers` forbids anything else in the workspace, apps, the database and frameworks.

## What it does

| Concern | Where | Rule |
| --- | --- | --- |
| Data centre | `config.ts` | EU only: API host `books.zoho.eu` or `www.zohoapis.eu`, accounts host `accounts.zoho.eu`, https, no port or credentials. Anything else fails at start-up, so a token can never be sent elsewhere. |
| Tokens at rest | `token-sealer.ts`, `token-manager.ts` | Refresh and access tokens are sealed with the same AES-256-GCM `v1:` envelope as Xero's (#1299). The key (`ZOHO_BOOKS_TOKEN_DEK_KEY`) is required: no key, no client. A value that is not an envelope is refused, never read as plaintext. Table: `zoho_books_connection` (migration 0369). |
| Base URLs | `config.ts` `validateBaseUrl` | `ZOHO_BOOKS_API_BASE_URL` and `ZOHO_BOOKS_ACCOUNTS_BASE_URL` are optional and strictly checked, because tokens are only ever sent to them: https only, no port, credentials, query or fragment, and the host must be `books.zoho.eu` or `www.zohoapis.eu` (API) / `accounts.zoho.eu` (accounts). Anything else fails with `api_base_url_not_allowed` / `accounts_base_url_not_allowed` and stops the API at start-up. Unset they default to the EU data centre. |
| Refresh | `token-manager.ts` | Single-flight per organisation (across processes with a `RefreshLock`); a refused refresh token marks the organisation `needs_reauth` and stops calls. The store's `saveRefreshed` and `markNeedsReauth` are compare-and-set on the `version` that was read, so a refresh that began before a reconnect cannot flag or overwrite the new connection. One attempt per refresh: after a timeout, a lost reply or a 5xx it is not repeated (Zoho may already have minted a token or rotated the refresh token); the next call re-reads the store first. The lifetime is read in seconds (`expires_in_sec`, or `expires_in` unless implausibly large, then milliseconds) and capped at 3600 s. |
| Limits | `gate.ts`, `call-budget.ts` | Per organisation: 100 requests a minute (sliding window), 5 in flight, and a daily call budget that stops hard (`budget_exhausted`, metric `zoho_books_daily_budget_exhausted_total`). A budget or shared rate window that cannot be read stops calls too. The window and budget are shared across processes when the shared ports are passed (below). |
| Timeouts, retries | `client.ts` | A timeout per request. GETs retry on 429, 500/502/503/504, timeouts and connection failures; any other method retries only on 429. Backoff is exponential with jitter and honours `Retry-After`. A 401 gets one token refresh and replay. |
| Errors | `errors.ts`, `classify.ts` | `auth`, `rate_limited`, `validation`, `not_found`, `conflict`, `server`, `network`, `unknown`, `budget_exhausted`. Each carries `certainty`: `rejected` (Zoho did not act) or `unknown` (it may have: 5xx, timeout, reset, unreadable reply). Provider text is never copied into an error. |
| Domain | `outcome.ts` | `toIssueFailure` gives `rejected` / `unknown`; `toLookupFailure` reads absence only from a 404. After `unknown` the domain looks the document up by its LAX reference before any retry. |
| Logging | `redact.ts` | Request and response bodies and queries are logged through an allow list (opaque ids, amounts, dates, our own references); everything else, and anything that looks like a token, email or phone number, is replaced. Headers are never logged. |

## Tests and the harness

`@auction/accounting-zoho-books/testing` is for the adapter PR: `createClientHarness()` gives a client wired to a
`FakeZohoTransport` (scripted replies, an unscripted request fails the test), a `FakeClock` (`settle(promise)` runs
timers forward), an in-memory token store, a recording logger and metrics. `runZohoBooksClientContract` and
`CLASSIFICATION_CASES` pin how every reply is classified.

## Shared across processes

By default the refresh single-flight, the per-organisation rate window (`gate.ts`) and the daily budget
(`InMemoryCallBudget`) live in one process's memory: with N worker replicas Zoho's 100-requests-a-minute
limit and the daily budget would become N times as large, and replicas could refresh one token at once.
The client therefore takes three shared ports (`ports.ts`):

- **`CallBudget`**: the daily budget, counted once for every replica.
- **`RateWindow`**: the per-organisation sliding window, taken once for every replica. The concurrency
  cap (5 in flight) stays per process.
- **`RefreshLock`**: held around "load, refresh, save". Under the lock the token manager re-reads the
  store first: if another process has stored a fresh access token it uses it and sends nothing. The
  `version` compare-and-set stays as the last line of defence.

Each fails closed: a budget or window that cannot be read, or a lock that cannot be taken, stops the
call before anything is sent (`budget_unavailable`, `rate_window_unavailable`, `refresh_lock_unavailable`).
The client cannot be built without all three: its constructor throws `zoho_books_shared_limits_required`
unless they are passed. The Redis implementations are in `@auction/finance-runtime`, and a runtime builds the
client only through `createZohoBooksHttpClient({ redis, ... })` there, which passes them (the HTTP client is not
wired in the worker yet). The in-memory defaults are opted into explicitly with `inProcessZohoBooksLimits()`
from `@auction/accounting-zoho-books/testing`, for tests and single-process tools only.

## The token store and connect flow

The adapter over `zoho_books_connection` is `DrizzleZohoTokenStore` in `@auction/finance-runtime`; the connect flow is `ZohoBooksConnectService` there. It runs `runZohoTokenStoreContract` in a database integration test.

## The adapter

`createZohoBooksAdapter({ api, orgs, writes })` returns one port per document kind (`invoices`, `payments`,
`creditNotes`, `bills`), `contacts` (customers), `vendors` (payout recipients) and `lookup`. Each is its own
small class, so a caller depends only on the port it uses. `orgs` comes from `parseOrgConfigs`, which checks the
per-organisation settings when the process starts: the Books organisation id, whether it is a test or the live
organisation (required, no default), the custom field that carries the
LAX reference, whether the organisation is VAT registered (required, no default), tax ids per VAT treatment, item
and revenue account per line role, the Stripe clearing deposit account, the bill expense account, optional
templates and numbering groups. None of this is hard-coded in a mapper. An entity left out (Bid, until its
organisation exists) is refused with a clear reason.

| Concern | Where | Rule |
| --- | --- | --- |
| Writes | `adapter/write-gate.ts` | Dry-run by default: every create and update is refused with `zoho_books_writes_disabled` before any request (dependency lookups included). Writing needs `writes: { mode: "test_org" \| "live", organizationIds }`, and each id must be a configured organisation of that mode's kind: `test_org` only reaches organisations configured `environment: "test"`, `live` only `environment: "live"` (`write_allow_list_wrong_environment` otherwise), so the mode is never just a label. The API handed to the gateways also refuses POST/PUT to any organisation not on that list. |
| Test data | `adapter/test-stamp.ts` | In `test_org` mode only, every POST and PUT (documents, contacts, payments, refunds, expenses, transfers, applying a remainder) carries the `Test data` reporting tag and the `TEST` marks: `TEST-` before the reference custom field, `reference_number`, and the LAX-numbered invoice number (`TEST-LAX-INV-…`), `TEST ` before a contact's name. The tag and option ids come from the organisation's `testData` block (`{ tagId, tagOptionId }`). An organisation without the block is refused (`zoho_books_test_stamp_missing`) before any request, and the write gate refuses any `test_org` body that lacks a mark, whatever built it. Lookups, the duplicate guard, read-back and the status check use the stamped value, so a resend adopts the document the first send made. `live` and `dry_run` never mark, and a `testData` block on a live organisation is not read. The tag goes on the document and on each of its lines; applying a remainder has no name or reference to prefix, so it carries the tag only. Whether Books accepts the tag on every kind is confirmed in the test organisation before the first send. |
| Rehearsal | `adapter/dry-run.ts` | `createZohoBooksDryRunAdapter({ orgs })` builds the exact request the Books adapter would (same organisation choice, dependency checks and mappers, so the same refusals) and sends nothing: it holds no HTTP client. A request that can be built is answered `issued` as `DRY-RUN` / `dry-run:<reference>` with our totals; the body is not kept (it carries personal data). Lookups find nothing. |
| One organisation per document | `adapter/api.ts` `orgFor`, `adapter/gateways.ts` `prepare` | The organisation is chosen once, from the product. A document whose `entity` disagrees, or that refers to a contact or invoice of another product, is refused (`zoho_books_entity_mismatch`) before any request. Every dependency lookup, the write and the duplicate-adopt lookup use that one organisation. |
| VAT registration | `adapter/org-config.ts`, `adapter/mappers/common.ts` | `vatRegistered` is stated per organisation. When false, no tax id may be configured or sent, and a line that carries VAT or claims the standard rate is refused (`zoho_books_mapping_vat_on_unregistered_entity`) and held for staff: never sent without its VAT, never sent with it. |
| VAT to the penny | `adapter/mappers/common.ts` `lineTax` | Books works VAT out per line from what we send; it cannot be handed our figure. A line is only sent when the VAT Books will compute (half-up, per line, inclusive or exclusive) equals the VAT LAX stated; otherwise `zoho_books_mapping_vat_differs_from_books`, nothing sent. Totals read back are still compared by the domain (a difference goes to review, never adjusted). |
| Translation | `adapter/mappers/*` | One pure mapper per document kind: the only code that knows Books field names. Lines go as quantity 1 and a two-decimal rate through one shared line rule (bills included); a line whose basis differs from the document's is refused. Every priced document and payment sends `currency_code`. No adjustment field is ever sent. |
| Customers and vendors | `adapter/mappers/contact.ts`, `adapter/resolve.ts` | Invoices, credit notes and payments go to a `customer` contact; bills only to a `vendor` contact (`vendors.upsertVendor`). A vendor's reference field holds the LAX reference with a `:vendor` suffix, because the field is unique across all contacts and one person may be both. A contact read back with the wrong type is refused. |
| Kinds | `adapter/kinds.ts` | One row per kind: path, list and item keys, id and number fields, how to read totals. A new kind adds a row. |
| Payout payments | `adapter/mappers/bill-payment.ts`, `adapter/gateways.ts` | A bill payment (a seller's or artist's payout paid) goes to `/vendorpayments`: the whole bill applied to it, paid through the Stripe clearing account (`payments.depositAccountId`), to the bill's vendor. Its vendor and bill are found in the same organisation first; any other account is refused (`zoho_books_mapping_unmapped_account`). Read back field by field (vendor, bill, amount, account, date, currency): a difference is `differs` (`zoho_books_bill_payment_mismatch`). A contact is read back as the party its reference names (`contactPartyOf`): a payee's `LAX-<P>-CON-vendor-…` contact as a vendor. To confirm in the test organisation: the vendor payment's list and item keys and field names (`vendorpayments`, `vendorpayment`, `payment_id`, `payment_number`, `bills[].amount_applied`, `paid_through_account_id`), that the LAX reference custom field is on vendor payments, and the Books page it opens on ("Payments made"). |
| Stripe fees and payouts | `adapter/mappers/movement.ts`, `adapter/gateways.ts` | An expense goes to `/expenses`: the organisation's Stripe fees account, paid through the Stripe clearing account (`payments.depositAccountId`), no tax. A transfer goes to `/banktransactions` as `transfer_fund`, from clearing to the bank Stripe pays into. Both accounts come from `stripe: { feesAccountId, bankAccountId }` in the organisation settings (from the accountant); without them both are refused (`zoho_books_mapping_stripe_accounts_missing`) and wait for a person. Each carries the LAX reference in the unique field and is read back by accounts, day, currency and amount (`zoho_books_movement_mismatch` is `differs`). To confirm in the test organisation: that bank transactions take the custom field, the field names read back, the Books page a transfer opens on (no link until then), and that `reference_number` and the unique field hold the longest reference (77 characters; the mapper refuses one over `BOOKS_REFERENCE_MAX_LENGTH`, 100, as `zoho_books_mapping_reference_too_long`). |
| Duplicate guard | `adapter/writer.ts` | Every document carries the LAX reference in a custom field Books refuses to accept twice. A create refused with one of the organisation's duplicate-value codes is looked up and adopted, so a repeat is the same document. The adapter keeps no state. |
| Read-back mismatch | `adapter/writer.ts`, domain `completeSending` | A payment Books made (fresh, or adopted after a duplicate refusal) that reads back different from what we sent is `differs` with Books' id, never `rejected`: the domain holds it for a person (`needs_review`, identity kept), and it is never sent again. The life cycle's lookup (`adapter/read-back.ts`, `ZohoReadBackLookup`) reads what it finds back with the same check (a payment field by field, a contact by its type), so a document whose answer never reached its lease (swept, lost, late) is `differs` there too, never `found`; one that cannot be checked (its invoice missing) is `differs` with `zoho_books_read_back_unconfirmed`. Contract fault `read_back_differs`. |
| Destination | `adapter/api.ts` `booksDestination`, `adapter/destination-binding.ts` | Every adapter says where it would call (`destination.destinationFor(product)`): the Books adapter the organisation `orgFor` chooses, the dry run none at all. The organisation each writing mode may reach is named in code, per deployment (`adapter/organisations.ts`): `BOOKS_ORGANISATIONS` is the production binding (`live`, empty in this programme) and `BOOKS_TEST_DEPLOYMENT_ORGANISATIONS` is read only when `APP_ENV=test` (`booksOrganisationsFor`). On test, Bid and Shop/Art may share the one test organisation `20121345788` (`TEST_SHARED_ORGANISATION_ID`, `environment: "test"` only): `parseOrgConfigs` and `parseBooksDestinationBinding` accept that and nothing else shared, and refuse any other organisation under `test_org` (`destination_binding_not_test_org`). Production and development never read the test table and still refuse a shared organisation. An id is `test_org` only in the test table and `live` only in the production table (a unit test fails if one id is in both). Naming the id sends nothing: a product still needs the organisation's settings, its connection and the `test_org` switch. `parseBooksDestinationBinding` checks the organisation settings against it at start-up: a configured organisation named for a mode must belong to the product's legal entity and be of that mode's environment, so the live organisation, named under `live`, can never be configured as a test one and receive rehearsal sends. A failure stops the whole worker at start-up. The adapter's destination and its gateways are built from the same `orgs` instance (`createZohoBooksAdapter`). |
| Payments read back | `adapter/gateways.ts` `paymentMatches`, `adapter/writer.ts` | A payment (fresh or adopted) is only accepted when Books holds the same customer, amount, currency, date and amount applied to each invoice. Otherwise the answer is `differs` (reason `zoho_books_payment_mismatch`) with Books' identity and totals: the document exists, so it goes to a person and is never retried. The same holds for a new contact that reads back as the wrong type. |
| Lookup | `adapter/lookup.ts` | Searches the kind's collection by the custom field, then reads the document and requires the stored reference to equal the one asked for, so a filter Books ignored can never adopt another document. Absence is only an empty search or a 404. |
| Dependencies | `adapter/resolve.ts` | A contact or invoice we refer to is found by reference in the document's organisation. Missing is a rejection; not confirmable is `unknown`. |
| Totals | `adapter/kinds.ts` | Books' sub total, tax and total are read back as whole pence (a fraction of a penny is `unknown`). The domain compares them with ours; a difference goes to review. |

| Stored copy (PDF) | `adapter/pdf.ts`, `adapter/dry-run.ts`, `adapter/rehearsal-pdf.ts` | `pdfs.fetchPdf(document, issued)` gives the PDF of an issued invoice or credit note so LAX keeps its own copy (buyers download that copy, never a Books link). The dry run answers with a one-page PDF that says it is a rehearsal and carries only the reference and totals. The Books adapter reads it with `GET /invoices/<id>` or `/creditnotes/<id>` and `?accept=pdf` (`client.getPdf`): `Accept: application/pdf`, at most `ZOHO_BOOKS_MAX_PDF_BYTES` (10 MB by default), and only a 2xx whose content type is `application/pdf` and whose bytes start `%PDF-` counts; anything else is `unavailable` (the copy is fetched again on a later tick) and nothing Books sent is logged, only the size. It is a read, so it works in every write mode. The worker's copy service stores the result (invoices and Bid credit notes). Contract: `runDocumentPdfContract`, run against the fake, the dry run, the adapter over the simulator, and the adapter and real fetch transport over a fake HTTP server on the loopback (`adapter/http-pdf.test.ts`). To confirm in the test organisation: that `?accept=pdf` returns the PDF for credit notes as for invoices. |

Every reason the adapter itself refuses with is in `ZOHO_BOOKS_REJECTIONS` (`adapter/rejections.ts`).

`@auction/accounting-zoho-books/testing` adds `InMemoryAccounting` (the fake), `SimulatedBooks` (Books at the
HTTP edge, with the unique reference field, per-line tax, per-organisation taxes, contact types, required currency
and injectable faults) and `runAccountingContract`, one suite run against both the fake and the real client and
adapter over the simulator. The fake refuses with the adapter's own reasons, so tests written against it see what
they would see against Books. In the fixtures London Art Exchange is not VAT registered (as in Books); the Bid
organisation is modelled as registered only so the VAT paths have an organisation to run against.

## Open questions for the owners and accountant (Books stays dry-run until answered)

- **Is London Auction Xchange LTD (Bid) VAT registered?** Its Books organisation (`20121345788`) is empty and used for testing until it is wiped and upgraded. The adapter
  takes the answer from `vatRegistered` in its organisation settings and has no default; until it is set, Bid
  cannot be configured at all.
- **What VAT should Shop / lax.art documents carry?** London Art Exchange Ltd is not VAT registered in Books, but
  the domain builders still produce standard-rated lines for Shop. Every such document is refused by the adapter
  (`zoho_books_mapping_vat_on_unregistered_entity`) and held for staff. Which treatment Shop lines should use is a
  domain decision, not something the adapter changes.
- **Partial credits whose VAT Books rounds differently.** Everything here rests on one assumption, not yet
  confirmed: that Books rounds a tax-inclusive line's VAT half-up, per line (`vatInsideGross`: half-up of
  gross x rate / (1 + rate)). On that assumption the domain gives each partial credit line the VAT Books would
  work out for it, kept within what is left on the invoice line (`creditVat`), and splits the credit that
  finishes a line into a few lines when Books' rounding of the parts would not add up to the VAT left
  (`creditLines` in `accounting-domain/src/document.ts`; `adapter/mappers/credit-note.test.ts`). Most partial
  credits and rests then match Books to the penny, but not all:
  - a partial credit whose Books VAT falls outside what is left on its line is clamped to the nearest bound and
    then differs from Books (about 0.75% of lines under the new rule in fuzzing, mostly after many small
    partials of one line: half-up rounds every gross of 3p mod 6p up, so they can use up a line's VAT early);
  - a rest of a few pence whose VAT no whole-pence line can carry (60 of 53,880 one-partial-then-rest runs on
    lines up to £3), or a rest after many partials whose roundings drifted by 2p or more;
  - with a note that the splits would take past 1,000 lines, splitting stops at the cap and the unsplit lines
    after it can differ.

  Every line that differs is refused (`zoho_books_mapping_vat_differs_from_books`) and goes to staff; the totals
  stay exact and wrong VAT is never posted. The rule is decided per credit note and stored with it
  (`creditVatRule: "books"` in the payload). A note stored before it has no marker and is only ever replayed, or
  rebuilt on release, with the earlier cumulative rule, exactly as it was made; the two rules are never mixed
  within one note or tried one after the other. Once a note with the marker exists the change is forward-fix
  only (see `docs/runbooks/zoho-books-go-live.md`, Moving a switch back).
  **To confirm with the accountant, in the Books test organisation:** that Books rounds tax-inclusive lines
  half-up per line, as `vatInsideGross` assumes. The headline case (3p of a 25p line gives 1p VAT) is an exact
  half: under banker's rounding Books would give 0p. No Zoho documentation found states the rule. A wrong
  assumption fails safe (the adapter's own check and the read-back totals refuse the note for staff), but it
  must be confirmed before Books goes live.

- **Seller and artist payouts (PR 12).** Which VAT treatment a bill line for what a seller or artist is owed
  carries, whether LAX's commission (and the VAT a signed agreement charges on it) stays netted inside the sale
  or is invoiced to the seller, whether Shop artists are paid as principal or agent, and which account a payout
  marked paid outside Stripe left. Until answered every payout bill and payment is parked in LAX and never sent.

Still to confirm in the Books test organisation before any live send: that list endpoints filter on the
custom field, the duplicate-value code, the field names read back for credit notes and payments
(`invoices[].amount_applied`, `currency_code`, `date`, `customer_id`), `contact_type` on a contact read back,
that a bill to a customer contact is refused, how Books rounds tax on tax-inclusive credit lines, and applying a
credit note to its invoice.

## The Art organisation is never reachable outside production

London Art Exchange's Books organisation (`ART_LIVE_ORGANISATION_ID`, `20111816759`) holds live
sales and must never receive test data. It is refused by id, whatever a deployment's settings
declare, unless the process is `APP_ENV=production`, the write mode is `live` and the organisation
is configured `environment: "live"`. An unset `APP_ENV` counts as `development`.

| Where | Refusal |
| --- | --- |
| `WriteGate` constructor and `permits()` | `write_allow_list_protected_org` |
| `parseOrgConfigs` | `protected_organization` |
| `parseBooksDestinationBinding` | `destination_binding_protected_org` |
| Worker and API start-up (`ZOHO_BOOKS_ORG_CONFIG`, searched as text) | `protected_organization` |

Ids are compared in canonical form (`isArtOrganisation`) and may not start with `0`. The Art id is
also refused under any entity other than `london_art_exchange` on every `APP_ENV`.

The connect flow (API, `/admin/finance/integrations/books/*`) calls
`assertArtOrganisationConnectable(appEnv, organisationId, entity)` before it stores any token. It
throws `protected_organization` for the Art organisation outside production, and under any entity
other than `london_art_exchange` on every environment.
