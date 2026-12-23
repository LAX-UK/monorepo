# Carry marketing consent to server purchase and sign-up events

Status: Approved 22 Dec 2026, all decisions D1–D9 and open-question defaults as recommended. Wording in D8 needs legal sign-off before `send` is switched on.

## The problem in one paragraph

Since the consent change on `main`, a marketing event reaches Meta (Conversions API or server
GTM) only when `event.consent.marketing === true`. Website events get that value from the
`x-lax-consent-*` headers that the web app sets from the `lax_consent` cookie. Purchase (payment
capture) and CompleteRegistration (identity check approved) are produced later by the server, from
a Stripe webhook, a staff action or the identity provider's webhook. There is no browser request
at that moment, so no consent value, so the events are no longer built at all. That is correct
for people who refused marketing cookies, but it also drops the conversion for people who
accepted them. This design records the person's choice on the browser request that **starts**
the action and carries it to the event that **finishes** it.

## What this design must keep true

- **Consent stays the only basis.** No legitimate-interest path comes back.
- **Specific.** A recorded choice covers one action (one payment, one payment group, one identity
  check), not the account and not future actions.
- **Withdrawable.** Turning Marketing off stops later sends for actions not yet finished.
- **Minimal.** Store only what the event needs; nothing that is only "nice for match quality".
- **Auditable.** For any sent conversion we can say which request recorded the choice, when, and
  with which cookie version.
- **One decision point.** The shared rule `isMarketingConsentGranted` in
  `packages/marketing-events` stays the single place that says yes or no, in the API gate and
  in the worker.

## What the code does today (facts this design builds on)

| Area | Where | What it does |
| --- | --- | --- |
| Shared rule | `packages/marketing-events/src/marketing-consent.ts` | `consent.marketing === true`, nothing else |
| API gate | `apps/api/src/infrastructure/header-marketing-consent.gate.ts`, used by `apps/api/src/services/marketing-event.service.ts` | `stage` / `emit` mark the outbox row `skipped` (`consent_denied`) when the rule says no |
| Worker | `apps/worker/src/jobs/marketing-event-processor.ts`, `apps/worker/src/marketing/meta-capi-batch-collector.ts` | Re-checks the rule before identity lookup; `system_generated` events skip sGTM and go to the CAPI batch |
| Consent headers | `apps/api/src/middleware/marketing-consent.ts` (mounted on every route in `app.ts`), `consentFromContextOrDeny` in `apps/api/src/lib/marketing-event-factory.ts` | Missing headers mean denied |
| Header source | `apps/web/src/lib/data/http/server-request-headers.ts` (`withConsent`), `apps/web/src/lib/analytics/consent-headers.ts`, proxy allow-list in `apps/web/src/lib/bff/proxy-policy.ts` | Only `marketing` and `analytics` (as `1`/`0`) are sent; the cookie `ts` and `v` are not |
| Cookie | `apps/web/src/lib/analytics/consent/cookie.ts` | `{ v: 1, ts, necessary, analytics, marketing, marketingOffered? }`, 180-day max age |
| Click ids | `marketing_click_ids` (one row per user, `_fbp`/`_fbc`), synced by `MarketingClickIdsSync` only with marketing consent; read by `ProfileUserIdentityResolver` in the worker | Per user, last browser wins; purged after 90 days |
| Payment start | `POST /payments` → `initiateBuyerCheckout` (card or bank-transfer rail); `POST /organisation…/purchases/pay-several` (payment group, `createdByUserId`); `POST /private-sales/:ref/payment` | All are authenticated browser requests; `POST /payments` already emits InitiateCheckout |
| Payment finish | `PaymentCaptureService` via `stripe_checkout_webhook`, `stripe_payment_intent`, `admin_manual` (staff record bank transfer, capture-and-process) | No browser request |
| Identity check start | `POST /kyc/session` → `kyc-session.service.ts` `createSession` | Authenticated browser request |
| Identity check finish | `KycDecisionProcessor` from the Veriff decision webhook | No browser request |
| Erasure | `apps/worker/src/anonymisation/bid-personal-data-policy.ts` (the single list of personal tables) | `marketing_click_ids` is `deleteBySubject` |
| Export | `apps/api/src/subject-export/categories/marketing.category.ts` | Interests and campaign attribution; click identifiers deliberately left out |
| Retention jobs | `apps/worker/src/jobs/purge-stale-marketing-*.ts` | Outbox terminal rows 30 days; click ids and attribution 90 days |
| Browser conversions | `apps/web/src/lib/analytics/events.ts` | `trackPurchase` exists but nothing calls it; no browser CompleteRegistration |

## Decisions

### D1. Which requests record the choice

Options:

1. Every authenticated request (refresh a per-user value continuously).
2. Only the requests that start an action whose finish is a server conversion.
3. Sign-up and checkout pages only, via a dedicated "record consent" call from the browser.

**Recommendation: option 2.** Record on these requests, and only these:

| Request | Action recorded against | Finishing event |
| --- | --- | --- |
| `POST /payments` (new or rejoined pending payment, card or bank transfer) | the payment | Purchase |
| `POST /organisation…/purchases/pay-several` | the payment group | Purchase (one per member payment) |
| `POST /private-sales/:ref/payment` | the private sale payment | Purchase |
| `POST /kyc/session` (new or reused session) | the identity check session | CompleteRegistration |

Reason: it is the narrowest reading of "the person who started this action chose Marketing".
Option 1 turns a per-browser choice into an account-level one. Option 3 adds a call the browser
can forget or race, and separates the record from the action it covers.

The invoice pay page (`/purchases/pay`) and "try again" both go through `POST /payments`, which
creates or rejoins the pending payment, so they are covered. Account sign-up itself is not a
capture point: CompleteRegistration is sent on identity check approval, so the identity check
start is the request that matters. Sign-up already sends `Lead` as a website event.

**The latest start wins, including a "no".** If the same action is started again and the
request says marketing is not granted (header `0` or missing), the earlier record for that action
is revoked. A later "no" must never be hidden by an earlier "yes".

### D2. What is recorded

| Field | Keep? | Why |
| --- | --- | --- |
| Marketing granted (only `true` rows are written; a "no" revokes) | Yes | The decision itself |
| Consent cookie `ts` and `v` | Yes | Audit: which choice, made when, under which banner version |
| `marketingOffered` from the cookie | Yes | Audit: Marketing was actually offered when chosen |
| `captured_at` (server time) | Yes | Max-age check (D4) and audit |
| `_fbp` / `_fbc` from that browser | Yes, when present | Main non-email match keys for Meta; they belong to the browser that consented |
| Subject (user id) and action kind + id | Yes | Who started what |
| Client IP, user agent | **No** | Only required for `action_source: website`; we send `system_generated` (D9). IP is the most sensitive field and adds little once hashed email and `_fbp` are present |
| `event_source_url` | **No** | Same reason; not needed for `system_generated` |
| GA4 client/session ids | **No** | Analytics, not marketing; not used by Meta |
| UTM attribution | **No** (not copied) | Already held in `marketing_attribution`, governed by its own flag and purge |

To make this possible the web app sends two extra headers **only when the cookie says
marketing is granted**: `x-lax-consent-meta` (cookie `v` and `ts`, and `offered` flag) and
`x-lax-meta-click-ids` (`_fbp`, `_fbc`, length-capped like the existing click-id body). Both go
into the proxy allow-list next to `x-lax-ga4-browser-ids`, and both are set in `withConsent` and
`marketingConsentHeaderValues`. The API parses them in the existing consent middleware and
ignores them when `x-lax-consent-marketing` is not `1`.

Reason: Meta matches mainly on hashed email and phone (resolved by the worker from the profile, as
today) plus `_fbp`/`_fbc`. That is enough for a useful match. Keeping IP and UA would mean holding
network data for weeks with no consent-specific need.

### D3. Where it is stored

Options:

1. Columns on `payment`, `payment_group` and the KYC session table.
2. A dedicated table keyed by action, owned by the marketing module.
3. On the user (account-level marketing preference).

**Recommendation: option 2**, a new table `marketing_consent_record`:

```text
marketing_consent_record
  id                uuid pk
  subject_id        text not null  -> user.id (on delete cascade)
  action_kind       text not null  -- 'payment' | 'payment_group' | 'private_sale_payment' | 'kyc_session'
  action_id         text not null
  consent_version   integer not null       -- cookie v
  consent_chosen_at timestamptz not null   -- cookie ts
  marketing_offered boolean not null
  fbp               text null
  fbc               text null
  captured_at       timestamptz not null default now()
  revoked_at        timestamptz null
  revoked_reason    text null       -- 'denied_on_restart' | 'withdrawn' | 'erased'
  used_at           timestamptz null  -- set when a conversion was staged from it
  unique (action_kind, action_id)
  index (subject_id) where revoked_at is null
  index (captured_at)
```

Reason: one owner and one retention rule. Payment rows are accounting records kept for years;
mixing short-lived marketing data into them makes retention and erasure harder and spreads
marketing knowledge into money code. Option 3 is wrong in principle: consent is per browser, and an
account flag would let a "yes" in one browser cover a purchase started in a browser that said
"no".

Migration: one additive migration in `packages/db` (new table only, no backfill: there is no
past consent to carry). Rows are upserted on `(action_kind, action_id)`.

**Retention and deletion**

- Purge: a daily worker job (next to `purge-stale-marketing-click-ids.ts`) deletes rows 90 days
  after `captured_at`, used or not. 90 days matches click ids and attribution and covers the
  30-day send window plus time to answer questions about a sent event.
- Erasure: add `deleteBySubject(marketingConsentRecord, "marketing_consent_record", …subjectId)` to
  `bid-personal-data-policy.ts`. The `subject_id` foreign key also cascades on user delete.
- Export: add the records to `marketing.category.ts` as `marketing_consent` entries (action kind,
  choice, chosen at, recorded at, revoked at, and the `_fbp`/`_fbc` values). A right-of-access
  request covers all personal data we hold, and these identifiers are tied to the person here, so
  they are included (see open question 7).
- The DPIA retention list gains one line.

### D4. Staleness and withdrawal

What can go wrong: the person turns Marketing off after starting checkout. Only that browser
sees the cookie change; the capture happens later on the server.

Recommendations:

1. **Max age: 30 days** between `captured_at` and the event. Older records are not used. Card
   payments finish in minutes; bank transfers and identity checks usually within days. Beyond 30
   days the choice is too old to count as current.
2. **Withdrawal while signed in revokes every open record of that person**, not just the one for
   the current browser. The web app already calls `DELETE /marketing/attribution` on withdrawal;
   add `DELETE /marketing/consent-records` beside it (authenticated, idempotent). Revoking all is
   the safe reading: a person who says "no" anywhere has told us they do not want this.
3. **Withdrawal while signed out** cannot be linked to an account at that time. On the next
   sign-in, if the cookie says marketing is off and its `ts` is newer than an open record, the web
   app makes the same revoke call. One call per sign-in, no extra work on other requests.
4. **Restarting the action with marketing off** revokes that action's record (D1).
5. **Unsent outbox rows.** The revoke call also marks every `pending` and `claimed` outbox row
   built from carried consent for that person as `skipped` (`consent_withdrawn`), in the same
   transaction as the revoke, whatever the age of the consent behind the row (skipping too many is
   the safe side). A pending row can no longer be claimed. A claimed row is the worker's send in
   progress: marking it skipped is the stop request. The worker checks the row is still `claimed`
   before it sends (in the event job and again in the batch job), and it never writes `pending`
   or `failed` over a row that is no longer `claimed` (retry, failure and stale-claim reset all
   say `WHERE state = 'claimed'`). The one case this cannot stop is a request already handed to
   the provider. A capture still open when the withdrawal arrives is ordered by a row lock: the
   conversion reads the record `FOR UPDATE`, so the revoke waits for the capture's commit and
   then skips the row the capture staged; a revoke that came first is seen as `revoked_at`.
6. **The rule enforces age at send time too.** The event payload carries `capturedAt` (D5), so
   the worker refuses a carried event whose record is older than 30 days. A replay from the admin
   tool of an old row is skipped by the same rule.

No account-settings switch is added. The email marketing preference is a separate consent
(PECR electronic mail) and must not be read as cookie consent, or the other way round.

### D5. Whose consent counts

**Recommendation: only the record made on the request that started this payment or identity
check, by the person who made that request.**

| Case | Outcome |
| --- | --- |
| Buyer starts card checkout with Marketing on; Stripe webhook captures | Send, as that buyer |
| Buyer started in browser A (yes), restarted in browser B (no) | Not sent: latest start wins |
| Organisation member starts pay-several for the organisation | Sent as **that member** (the group's `createdByUserId`), never as other members or the organisation |
| Payment for a legal-entity buyer started by a member, captured later | As above: the member who started it |
| Buyer starts a bank transfer (yes); staff record the transfer (`admin_manual`) | Send: the buyer started it; staff only recorded the money |
| Staff create or capture a payment the buyer never started in a browser | Not sent: no record |
| Staff acting on a client's behalf in any staff session | Not recorded: staff requests never write records |
| Guest checkout | Not applicable on Bid (no guest checkout). Shop is out of scope (D7) |
| Identity check started (yes), approved by the provider webhook | Send CompleteRegistration as that user |

The event's `userIdOrAnon` is the record's `subject_id`, so the hashed email and phone sent to
Meta are those of the person who consented, not the payment's `buyerId` if that differs.

### D6. Building the event (ports and ownership)

One owner: a new `CarriedConsentConversions` service in `apps/api/src/services/marketing/`. It is
the only code that reads records and builds Purchase or CompleteRegistration from them.

Ports (narrow, in `apps/api/src/services/interfaces/`):

- `IMarketingConsentRecorder` with `record(action, subjectId, requestConsent)` and
  `revokeAllFor(subjectId, reason)`. Used by the four start routes and the revoke route.
  Implemented by a Drizzle repository.
- `IServerConversions` with three methods. `purchaseCaptured({ paymentId, paymentGroupId, lotId,
  valueMinor, currency }, tx)` and `privateSalePaymentSettled({ dealPaymentId, valueMinor,
  currency }, tx)` build a Purchase. `identityCheckApproved({ kycSessionId, userId }, tx)` builds a
  CompleteRegistration. `PaymentCaptureService`, `DealPaymentSettlementService` and
  `KycDecisionProcessor` receive it (nullable, like other optional dependencies). They pass facts;
  they never see consent.

Inside `IServerConversions`, each method names the records it may use (the payment, then its group
for `purchaseCaptured`; the deal payment for `privateSalePaymentSettled`; the KYC session for
`identityCheckApproved`) and runs the same steps. The built order is:

1. Open a savepoint inside the caller's transaction, so a failure here is rolled back alone and
   the capture, settlement or approval is never undone by marketing.
2. Lock the record with `FOR UPDATE`. None, revoked, or older than 30 days → count the reason and
   stop.
3. Build the event with `actionSource: "system_generated"`, `consent: { marketing: true,
   analytics: false, basis: "consent", source: "carried", capturedAt }`, and the record's
   `_fbp`/`_fbc`.
4. Call `MarketingEventService.stage(event, tx)`. If a row with the event id already exists
   (a duplicate), stop and leave the record unused. Otherwise set `used_at` on the record
   (`markUsed`).
5. Commit. Only then call `enqueue` for the staged event, as before the removal. The gate
   decides; the service does not.

Type changes in `packages/types/src/marketing-events.ts`:

- `MarketingEventConsent` gains optional `source: "request" | "carried"` and `capturedAt`
  (unix seconds, required when `source` is `carried`).
- `MarketingEventBase` gains optional `clickIds?: ClickIds` (the type already exists).

Shared rule change (still one function, used by API gate, worker and batch collector):

```text
granted = consent.marketing === true
          and (consent.source !== "carried"
               or now - consent.capturedAt <= CARRIED_CONSENT_MAX_AGE)
```

Worker: when the event has `clickIds`, use them and do not read the per-user
`marketing_click_ids` row. That keeps the identifiers from the consenting browser only.

**action_source.** `system_generated`. The event is produced by our server from a webhook, and we
deliberately do not keep the website-only fields Meta requires for `website`. It also keeps the
current worker routing (straight to the CAPI batch). Option rejected: `website` with stored URL,
IP and UA (against D2).

**event_id and deduplication.** Reuse the stable ids used before the removal:
`payment_captured_<paymentId>` and `kyc_approved_<userId>`. The outbox's unique `event_id` makes
retries and double webhooks safe. No browser Purchase or CompleteRegistration fires today
(`trackPurchase` is unused), so there is nothing to deduplicate against. Rule for later: if a
browser Purchase is ever added, it must use the same `event_id` and event name.

### D7. Scope

**In:** Bid (`apps/api`, `apps/web`, `apps/worker`): Purchase and CompleteRegistration.

**Out:** Lax shop (`apps/shop`, `apps/shop-api`). It does not use `@auction/marketing-events`
or send to Meta from the server. Its `marketingConsent` field is an email opt-in, not cookie
consent. If shop gets server conversions, it should reuse this table and rule in its own design.
Also out: art, event, account and auth apps (no server conversions).

### D8. Copy

The privacy notice now says server conversions are sent "only when you have allowed marketing
cookies". That stays true, but people should be told the choice is carried. Drafts (for a lawyer
to check):

**Privacy notice** (`apps/web/src/app/(marketing)/privacy/page.tsx`, replace the sentence
"Server-side conversion events are sent only when you have allowed marketing cookies."):

> Server-side conversion events are sent only when you have allowed marketing cookies. If
> Marketing is allowed when you start a payment or an identity check, we keep a record of that
> choice with that payment or check. When the payment completes or the check is approved, we may
> then tell Meta, using hashed contact details and the Meta cookie identifiers from that browser.
> We do this only within 30 days of you starting, and not if you turn Marketing off first. We keep
> the record for 90 days.

**Cookie policy** (`apps/web/src/app/(marketing)/cookies/page.tsx`, after the `_lax_attr`
paragraph):

> If Marketing is allowed when you start a payment or an identity check, we note that choice,
> with the <code>_fbp</code> and <code>_fbc</code> values from this browser, against that
> payment or check. This lets us report the completed purchase or verified account to Meta
> later. Turning Marketing off cancels any notes not yet used.

**DPIA** (`docs/privacy/dpia-meta-capi.md`): rewrite processing activity 3 to describe the
carried record, add the retention line and the withdrawal behaviour. Also update
`docs/marketing/tracking-overview.md`.

The copy change must be merged and live before sending is switched on (D9).

### D9. Testing, rollout and observability

**Feature flag.** `MARKETING_CONSENT_CARRY` with three values, default `off`:

- `off`: nothing recorded, nothing sent.
- `record`: records written and revoked, purge and erasure live, no events built.
- `send`: as `record`, plus conversions built and staged.

Recording first lets us check counts and withdrawal handling with nothing leaving for Meta.

**Tests (lowest useful layer).**

- Shared rule: request consent; carried at 0 s, 30 days, 30 days + 1 s; carried without
  `capturedAt`; old `legitimate_interest` rows still refused.
- Recorder: headers parsed only with marketing `1`; restart with `0` revokes; missing cookie
  `ts` means no record; staff requests write nothing; click-id length caps.
- `CarriedConsentConversions`: each outcome (no record, revoked, expired, duplicate, failed,
  group lookup, sent), and that it stages through the gate. Private sale payments have their own
  port method, `privateSalePaymentSettled({ dealPaymentId, valueMinor, currency }, tx)`, called by
  `DealPaymentSettlementService` after `markPaid` (they do not settle through
  `PaymentCaptureService`); event id `private_sale_paid_<dealPaymentId>`, no lot.
- A failing port never undoes the capture, the settlement or the approval: the conversion runs in
  a savepoint and is caught; tests cover a throwing port in each caller and a database error that
  leaves the outer transaction usable.
- `PaymentCaptureService` and `KycDecisionProcessor`: call the port once on a first capture or
  approval, not on repeats; nothing when the port is null.
- Worker: carried event older than 30 days is skipped; `clickIds` on the event win over the
  per-user store.
- Erasure policy and export contract tests include the new table.
- One integration test (`carried-consent-conversions.integration.test.ts`, runs in CI with the
  database): start payment with marketing on → capture → outbox row with carried consent; same
  with withdrawal before capture → no row; withdrawal after staging skips every unsent row of the
  person; a withdrawal during an open capture waits and then skips the row.
- Test environment (test.lax.bid): send with `META_CAPI_TEST_EVENT_CODE` and check events in Meta's test tool.

**Observability (no personal data).**

- `marketing_consent_record_total{action_kind, outcome}` with `recorded`, `revoked_restart`,
  `revoked_withdrawn`, `pending_skipped` (unsent outbox rows skipped by a withdrawal), `failed`
  (and `purged` once the purge job reports it).
- `marketing_carried_conversion_total{name, outcome}` with `staged`, `no_record`, `revoked`,
  `expired`, `duplicate` (the event id already had a row), `failed` (contained: the capture,
  settlement or approval is never rolled back by marketing), `flag_off`.
- The existing worker `marketing_events_outcome_total` covers sent and skipped by reason; add
  `consent_withdrawn`.
- Logs carry event name, action kind and reason only (event ids embed user ids, so they are not
  logged either, nor sent as Sentry extras). Never user ids, emails, click ids, IPs or
  the consent cookie value.

**PR breakdown (small, in order).**

1. Types and shared rule (`source`, `capturedAt`, `clickIds`, max age) with tests. No behaviour
   change.
2. Migration and repository for `marketing_consent_record`; erasure rule; export entries; purge
   job; DPIA retention line.
3. Web: send `x-lax-consent-meta` and `x-lax-meta-click-ids` with marketing on; proxy allow-list;
   API middleware parsing.
4. Recorder on the four start routes and `DELETE /marketing/consent-records`; web withdrawal and
   sign-in revoke calls. Behind `record`.
5. Copy: privacy notice, cookie policy, DPIA, tracking overview (after legal check).
6. `CarriedConsentConversions`, wiring into payment capture and identity check approval, worker
   click-id precedence. Behind `send`.

**Rollout.** Deploy 1–4 → `record` on test, then production → watch record and revoke counts
for a week → merge 5 → `send` on test with the test event code (production must not have a test event code set) → `send` in production.
Rollback is setting the flag to `off`; records then age out by the purge job.

## Open questions for the owner

| # | Question | Recommended default |
| --- | --- | --- |
| 1 | Is 30 days the right maximum time between starting and finishing? | 30 days |
| 2 | Keep records 90 days? | 90 days, same as click ids |
| 3 | Include pay-several groups and private-sale payments in the first release? | Yes |
| 4 | Send Purchase when the buyer started a bank transfer and staff recorded the money? | Yes |
| 5 | Should any withdrawal by a signed-in person revoke all their open records? | Yes |
| 6 | Revoke on next sign-in after a signed-out withdrawal? | Yes |
| 7 | Include `_fbp`/`_fbc` in the data export? | Yes for these records (right of access covers them); lawyer to confirm, and to say whether the existing click-id store should follow |
| 8 | `action_source` for these events | `system_generated` |
| 9 | Add an account-level marketing-cookie setting? | No |
| 10 | Who signs off the copy before `send` is turned on? | Owner plus legal counsel |
