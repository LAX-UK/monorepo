# Zoho CRM integration

Region: **EU**.

| Host | Production | Sandbox (test worker) |
|------|------------|------------------------|
| Accounts | `https://accounts.zoho.eu` | same |
| CRM API | `https://www.zohoapis.eu` | `https://sandbox.zohoapis.eu` |
| Campaigns / legacy | `https://www.zohoapis.eu` (`ZOHO_API_HOST`) | unchanged |

Campaigns newsletter sync uses `ZOHO_API_HOST`. CRM sync uses **`ZOHO_CRM_API_HOST`** so test can target the sandbox without breaking Campaigns.

## OAuth

Register a server-side OAuth client at [Zoho API Console (EU)](https://api-console.zoho.eu).

Scopes (sandbox integration user). This is the one full list; the feature sections below name the scopes they add. Zoho only grants the scopes asked for when the refresh token is generated, so after adding any scope generate a **new refresh token** and replace `ZOHO_REFRESH_TOKEN`.

CRM sync (leads, contacts, deals, erasure, org check):

- `ZohoCRM.modules.leads.ALL`
- `ZohoCRM.modules.contacts.ALL`
- `ZohoCRM.modules.deals.ALL`
- `ZohoCRM.settings.fields.READ`
- `ZohoCRM.coql.READ`
- `ZohoCRM.settings.recycle_bin.DELETE`
- `ZohoCRM.org.READ`

Artworks from Zoho Products, including their pictures (`ZOHO_ARTWORK_SYNC_MODE`):

- `ZohoCRM.modules.products.READ` (Products, the record image `Record_Image` and its `/photo` download)
- `ZohoCRM.modules.attachments.READ` (a Product's attachments: the list and each file's download)
- `ZohoCRM.modules.custom.READ` (Artists)

Artwork state to Zoho Products (`ZOHO_ARTWORK_WRITEBACK_MODE`):

- `ZohoCRM.modules.products.UPDATE`
- `ZohoCRM.users.READ` (optional; see Status ownership)

Campaigns suppression (`ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE`):

- `ZohoCampaigns.contact.READ`

A scope missing from the token makes Zoho answer `401` with `OAUTH_SCOPE_MISMATCH`. For the Product pictures the worker logs one warning `{ alert: "zoho_scope_missing", scope, refusal, caller }` naming the scope, lists it under `zoho.missingScopes` in `GET /health/ready` (the worker stays ready), sets the metric `auction_worker_zoho_missing_scope{scope}` to 1, and stops calling that endpoint for 15 minutes instead of retrying it for every Product. Until the scope is granted, every artwork in LAX Admin shows "Still missing: image". A call that works again clears all three.

GitHub **test** / **production** environment secrets: `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, and `ZOHO_REFRESH_TOKEN` (wired into Terraform as `TF_VAR_zoho_*`) — never in chat.

Test Terraform sets `ZOHO_CRM_SYNC_MODE=off` until all three OAuth secrets are present; otherwise the mode comes from GitHub **test** environment variables (default `dry_run` in CI). Org check runs only for `canary` / `live`.

## Test rollout controls (GitHub environment `test`)

Set these **variables** (not secrets) on the monorepo test environment; Terraform test workflows pass them as `TF_VAR_zoho_crm_*`:

| Variable | Default in CI | Purpose |
|----------|---------------|---------|
| `ZOHO_CRM_SYNC_MODE` | `dry_run` | `off` \| `dry_run` \| `canary` \| `live` on test worker |
| `ZOHO_CRM_ENABLED_EVENT_TYPES` | `user.registered` | Comma-separated allowlist |
| `ZOHO_CRM_AUCTION_PIPELINE` | empty | e.g. `LAX Platform` before deal events |
| `ZOHO_CRM_DEAL_STAGE_LOT_WON` | empty | e.g. `Lot Won` |
| `ZOHO_CRM_DEAL_STAGE_PAYMENT_CAPTURED` | empty | e.g. `Paid` |
| `ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED` | empty | e.g. `Refunded` |
| `ZOHO_CRM_DEAL_STAGE_SHOP_PAID` | empty | e.g. `Paid` |
| `ZOHO_CRM_DEAL_REFUND_STATUS_FIELD` | API name of the Deals "Refund status" picklist (default `Refund_Status`). See [Deal refund fields](#deal-refund-fields) |
| `ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD` | API name of the Deals "Refunded so far" currency field (default `Refunded_So_Far`). Both are checked at start-up: each must be a Zoho API name (letters, digits and `_`, starting with a letter; empty means the default) and the two must differ |
| `ZOHO_CRM_LEAD_STATUS_NEW` | `New (Unassigned)` | Lead Status a new website lead starts with; must exist in the org's Lead Status picklist (the sandbox has `New`) |

`SHOP_ZOHO_CATALOGUE_SYNC_ENABLED` is not in this table because no monorepo workflow passes it; see the list below.

**Set in the infra repo, not by these workflows.** The monorepo Terraform workflows do not pass the variables below as `TF_VAR_*`, so the worker and shop-api get them only if the private infra repo sets them on the app spec; otherwise the app's own default applies. This document does not record the values infra sets; check the infra repo before relying on one.

| Variable | App | Default when unset | Notes |
|----------|-----|--------------------|-------|
| `SHOP_ZOHO_CATALOGUE_SYNC_ENABLED` | worker | `false` | `shop.artwork.created` → Products is skipped while `false` |
| `SHOP_ZOHO_FINANCIALS_ENABLED` | worker | `false` | Order financials on `shop.order.paid` |
| `ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE` | worker | `off` | See [Campaigns suppression](#campaigns-suppression-inbound) |
| `ZOHO_CRM_EXPECTED_ORG_TYPE` | worker | unset | Must be `sandbox` on test before any Zoho mode there goes `canary`/`live`; without it the worker refuses to start |
| `ZOHO_ARTWORK_WRITEBACK_MODE`, `ZOHO_ARTWORK_LISTING_MODE`, `ZOHO_FULFILMENT_MIRROR_MODE` | shop-api | unset | shop-api's copies, used only to word the [mirror status](#mirror-status-per-record-lax-admin-read); unset, the badge says only what the delivery ledger shows. The workflows pass these modes to the worker only; set them to the worker's values |

After changing vars, re-run **Terraform test up** (with image contracts) or **Terraform apply test** so the worker spec updates.

**Zoho CRM maintenance (test)** workflow (`zoho-crm-maintenance-test.yml`): manual `backfill-dry-run`, `backfill`, `replay-skipped`, or read-only `delivery-status` (counts and recent retry/dead-letter rows from `domain_event_delivery`; no event payloads). Backfill exits non-zero when any Zoho row returns an error. CI builds `@auction/db` and `@auction/persistence` only (tsx runs worker scripts); do not set job-level `NODE_ENV=production` before `pnpm install` or TypeScript builds lose `@types/node`.

## Worker env (CRM)

### Canary is live

`ZOHO_CRM_SYNC_MODE=canary` does exactly what `live` does; nothing in the worker tells them apart. In both, the CRM sync sends allowlisted events to Zoho over HTTP (`resolveZohoDeliveryMode` in `zoho-crm-config.ts`; the projector only branches on `off`, `disabled_type` and `dry_run`), the held-deal release sweep runs (`zoho-projector.ts`), the startup org check runs and, outside production, `ZOHO_CRM_EXPECTED_ORG_TYPE` must be `sandbox` (`writesToZohoCrm` in `zoho-live-modes.ts`), and `backfill:crm-users` writes. The only difference is the word in the logs and env. What makes a rollout a canary is the allowlist, `ZOHO_CRM_ENABLED_EVENT_TYPES`, which narrows `live` in the same way: a "canary" is `live` (or `canary`) with a short allowlist. The artwork, listing, stock location, fulfilment and QC modes have no `canary`.

| Variable | Purpose |
|----------|---------|
| `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` / `ZOHO_REFRESH_TOKEN` | OAuth |
| `ZOHO_CRM_API_HOST` | CRM API base (sandbox in test) |
| `ZOHO_CRM_EXPECTED_ORG_TYPE` | `sandbox` or `production` — startup org check (`canary`/`live` only) |
| `ZOHO_CRM_SYNC_MODE` | `off` \| `dry_run` \| `canary` \| `live`. `canary` and `live` behave the same in every way (see [Canary is live](#canary-is-live)) |
| `ZOHO_CRM_ENABLED_EVENT_TYPES` | Comma-separated allowlist (**required** whenever `ZOHO_CRM_SYNC_MODE` is not `off`). The worker refuses to start when it is empty, lists a type the `zoho` consumer does not receive, enables a deal type without its pipeline and stage, or enables a deal or Shop order type (`bid.lot_won`, `payment.captured`, `payment.refunded`, `shop.order.paid`, `shop.refund.completed`, `shop.fulfilment.status_changed`) while `user.identity_deleted` is off (`zohoCrmAllowlistIssues` in `zoho-crm-config.ts`) |
| `ZOHO_CRM_UPSERT_TRIGGER` | JSON array; default `[]` suppresses workflows |
| `ZOHO_CRM_AUCTION_PIPELINE` | Deal pipeline name (required at start-up when a deal type that sets a stage is enabled) |
| `ZOHO_CRM_DEAL_STAGE_*` | Stage names per milestone (required at start-up when that event type is enabled) |
| `ZOHO_CRM_LEAD_STATUS_NEW` | Lead Status written when the platform creates a lead (default `New (Unassigned)`) |
| `ZOHO_CRM_CURSOR_BATCH_SIZE` | Domain events ingested into the delivery ledger per projector tick (default `100`) |
| `ZOHO_CRM_TICK_TIME_BUDGET_MS` | Max ms per projector tick spent claiming and running Zoho deliveries (one claim at a time) |

Production worker keeps `ZOHO_CRM_SYNC_MODE=off` until [Phase 0 runbook](../runbooks/zoho-crm-phase0-prerequisites.md) exit criteria pass.

**Shop:** catalogue sync requires the env var above. A Shop original enquiry creates a Lead and needs no stage variable. A Shop refund uses `ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED`, as a Bid refund does (a partial refund adds a note and needs no stage, but the variable is required whenever the type is enabled); fulfilment milestones add notes and need no stage variable.

## Architecture

- Domain events → `zoho` projector → `CrmSyncService` (dispatcher) → person/deal/lifecycle handlers → `CrmGateway` (Zoho adapter + rate limiter, wired in the worker container).
- Idempotency: Zoho external fields (`LAX_Subject_ID`, `LAX_Deal_Key`) + `crm_record_link` (including tombstones and persisted deletion-request flags).
- Deliveries use `domain_event_delivery` with explicit **`skipped`** status (dry run, disabled type, policy) and `replay:crm-skipped` script for skipped rows.
- Metrics: `auction_zoho_crm_api_credits_remaining` (from `X-API-CREDITS-REMAINING` when present); `auction_delivery_oldest_pending_age_seconds{consumer="zoho"}`; `auction_delivery_dead_letter_total{consumer="zoho"}`.

## Event mapping (catalog consumers)

Every event type the `zoho` consumer receives. Each one writes to Zoho only when it is listed in `ZOHO_CRM_ENABLED_EVENT_TYPES` (or is always-on, below); otherwise its delivery is recorded as `skipped` and `replay:crm-skipped` can send it later. No default enables any of them.

| Event type | What it does in Zoho CRM |
| --- | --- |
| `user.registered` | Creates or updates the person's Lead (`LAX Account sign-up`); a person who is already a Contact is updated. |
| `user.email_verified` | Patches `Email` on the person's Lead or Contact. |
| `user.profile_updated` | Patches name, email and phone on the person's Lead or Contact. |
| `user.deletion_requested` | Flags the person in the ledger; deal writes for them are then skipped (`deletion_requested`). Always-on when any person event type is enabled. |
| `user.deletion_cancelled` | Clears that flag. Always-on when any person event type is enabled. |
| `user.identity_merged` | Merges the retired subject's CRM links (person and deals) into the kept subject in the ledger. Always-on when any person event type is enabled. |
| `user.identity_deleted` | Deletes the person's Lead/Contact, platform notes and tasks, and purges them from the recycle bin. Always-on when any person event type, or `marketing_enquiry.received`, is enabled. |
| `marketing_enquiry.received` | Creates or updates a Lead for a Bid enquiry (private sale or contact form). |
| `bid.first_for_user` | Sets `Eligibility_LAX_Bid` on the person. |
| `bid.lot_won` | Creates the lot's Deal at `ZOHO_CRM_DEAL_STAGE_LOT_WON`, or holds it until the buyer has a Contact. |
| `payment.captured` | Moves the lot's Deal (or held deal) to `ZOHO_CRM_DEAL_STAGE_PAYMENT_CAPTURED`; a buyer with no Contact gets the paying-buyer steps below. |
| `payment.refunded` | Judged on the payment's refund state when the event is handled: the worker reads the payment's total and the sum of its `payment_refund` rows (integer pence; a refund later reported failed is taken back by its negative `refund_reversal` row). **Full refund** (refunded so far at least the payment total): moves the lot's Deal to `ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED`. **Partial refund**: adds one Note, "Lot partly refunded (refund event <event id>)", with the total refunded so far and the payment total; the stage and `Amount` are left alone (`note` row keyed `payment-refund:<event id>`). Either way the [Deal refund fields](#deal-refund-fields) are brought up to date. A payment no longer found is skipped (`payment_refund_missing`); a held deal is skipped (`deal_held_until_contact`). |
| `shop.order.paid` | Creates the order's Deal at `ZOHO_CRM_DEAL_STAGE_SHOP_PAID`, or holds it with the paying-buyer steps below; sends order financials when `SHOP_ZOHO_FINANCIALS_ENABLED`. The stage is sent only when the Deal is created: a redelivery updates the other fields, so it never moves a refunded Deal back to paid (the same holds for `bid.lot_won`). |
| `shop.refund.completed` | A succeeded Shop refund is judged on the order's refund state when the event is handled (the event carries ids only; the worker reads the refund and the order's succeeded refunds, in pence). **Full refund** (succeeded refunds, this one included, at least the order total): moves the order's Deal to `ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED`, as `payment.refunded` does for a lot. **Partial refund**: adds one Note to the Deal, "Shop order partly refunded (refund <first 8 characters of the refund id>)", with this refund's amount and the total refunded so far; the stage and `Amount` are left alone. The note is recorded like a fulfilment note (`note` row keyed `shop-refund:<refund id>`). A failed refund is skipped (`refund_not_succeeded`); a refund no longer in the Shop is skipped (`shop_refund_missing`); a held deal is skipped (`deal_held_until_contact`). While the order has no deal link and the `zoho` delivery of its `shop.order.paid` is still pending, processing or retryable, the refund waits (`deal_link_missing`, retried every minute without using up delivery attempts, so it is not dead-lettered while the paid delivery is still retryable, e.g. through a long Zoho outage), so the deal is moved once it exists. Such a wait uses up no attempts for at most 24 hours from the delivery's creation; after that each retry counts again and the delivery dead-letters (replayable) after the usual 12 attempts. Otherwise (the paid event was skipped: dry run, not allowlisted, stage not set, deletion requested, or paid before go-live) the refund is skipped `deal_link_missing`, and `replay:crm-skipped` sends it again with the paid event: while the replayed paid delivery is still to run, the refund waits for it. Either way the [Deal refund fields](#deal-refund-fields) are brought up to date. **Known gap:** a refund on a deal still held for a Contact is skipped and not applied when the deal is later released, so that deal is created at the paid stage (same as Bid). |
| `shop.fulfilment.status_changed` | At a milestone, adds one Note to the order's Deal: `in_transit` → "Shop order dispatched", `delivered` → "Shop order delivered", `collected` → "Shop order collected". The note carries the milestone only. Other statuses are skipped (`fulfilment_status_not_milestone`); a held deal is skipped (`deal_held_until_contact`). The note is recorded in `crm_record_link` (`note` row keyed `fulfilment:<fulfilment id>:<status>`), so a redelivery never adds it twice, and it is deleted with the person's other platform notes on erasure. The row is claimed as pending (`__note_pending__`, with the deal and the note's title) before the note is sent, by an insert that does nothing when the row exists, so two deliveries never both send it; it is made real once Zoho answers. Only a definite refusal (Zoho answered with a 4xx other than 408, refused the record, or the request was never sent) sets it back, so the retry sends again. Any other failure (timeout, 5xx, dropped connection, or the ledger write after the send) leaves it pending: the next attempt looks the note up on the Deal by its title and records the one it finds; if there is none, it waits (`deal_note_in_flight`, retried every minute without using up delivery attempts, at most 24 hours from the delivery's creation, as for `deal_link_missing`) until the claim is 10 minutes old, then claims it again and sends. On erasure a pending note is looked up the same way and deleted with the person's other platform notes. Added once, never twice |
| `shop.artwork.created` | Upserts a Zoho Product, only with `SHOP_ZOHO_CATALOGUE_SYNC_ENABLED`. |
| `shop.artwork.interest_registered` | A signed-in enquiry about a Shop original creates or updates a Lead (`LAX Shop enquiry`); `notify_me` interest is skipped. |
| `shop.guest_lead.recorded` | Creates or updates a guest Lead (`LAX Shop guest`). |
| `shop.guest_lead.claimed` | Merges the guest lead into the account that claimed it. |
| `shop.guest_lead.erased` | Deletes and purges the guest Lead. Always-on when `shop.guest_lead.recorded` or `marketing_enquiry.received` is enabled. |
| `shop.stock_hold.expired`, `shop.third_party_sale.recorded`, `shop.sale_fee.approved` | Routed to the consumer but not mapped: always skipped (`unmapped_event`). |
| `shop.refund.reversed` | Not routed to the CRM consumer yet: after a Stripe refund reversal the deal stays at the refunded stage. |

Deal events (lot won, payments, Shop order, refunds, fulfilment notes) require an existing person link — run `backfill:crm-users` for shop-only buyers before enabling them. The Shop fulfilment mirror (`zoho_fulfilment`, `ZOHO_FULFILMENT_MIRROR_MODE`) also hears `shop.fulfilment.status_changed`; it writes the Dispatch/Framing modules, not the Deal, and is unaffected by this allowlist.

### Deal refund fields

Every `payment.refunded` (Bid lot Deal) and succeeded `shop.refund.completed` (Shop order Deal) also writes two fields on the Deal, after its stage change or note. The Deal's stage still moves only on a full refund; these fields show partial refunds at a glance.

**Before enabling the refund events, an admin adds the two fields** in the sandbox first (Setup → Customization → Modules and Fields → Deals → Edit layout), then in production with the owner's go. The worker does not create them and nothing here calls Zoho to check them; a missing field makes Zoho refuse the write and the delivery fails with the field's name.

| Module | Field label | Type | Picklist values (exactly, in this order) | API name (default) | Set by |
|--------|-------------|------|-------------------------------------------|--------------------|--------|
| `Deals` | Refund status | Pick List, default `None`, read-only except for the integration user | `None`, `Partly refunded`, `Fully refunded` | `Refund_Status` | `ZOHO_CRM_DEAL_REFUND_STATUS_FIELD` |
| `Deals` | Refunded so far | Currency (GBP, the org's home currency; 2 decimal places), read-only except for the integration user | — | `Refunded_So_Far` | `ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD` |

Zoho derives the API name from the label (`Refund_Status`, `Refunded_So_Far`); if it gives another, set the variable to the API name Zoho shows. The picklist values must match exactly: Zoho refuses a value its picklist does not have.

What is written:

- **Refunded so far** is the cumulative total LAX holds when the event is handled (Shop: the order's succeeded refunds; Bid: the payment's `payment_refund` rows), never the one refund's amount. It is kept in integer pence and turned into pounds only in the Zoho request (`1250` → `12.5`).
- **Refund status** follows from it: `None` at 0, `Partly refunded` below the order or payment total, `Fully refunded` at or above it.
- **Idempotent.** A redelivery of the same event writes the same values again; the partial refund note is still added once.
- **Order-safe.** The ledger keeps the event that last wrote the fields (`crm_record_link`, entity `deal_refund_state`, keyed by the deal's entity id; module `__refund_state__`, no Zoho record). An older event handled after a newer one (a retry) writes nothing (`refund_state_superseded`; its stage change or note still applies), so it never lowers Refunded so far. The write is made under a claim on that row (module `__refund_state_pending__` while in flight): a second delivery for the same deal waits (`deal_refund_state_in_flight`, retried every minute without using up attempts) until the first records its write, or takes the claim over after 10 minutes. A refused or failed write lets the claim go, so the retry writes again.
- **Reversal.** A Bid refund later reported failed is taken back in LAX by a negative `refund_reversal` row; `payment.refund_reversed` and `shop.refund.reversed` are not routed to the CRM. The next refund event for that deal writes the lower total LAX then holds (down to `None` at 0). As before, the worker never moves a Deal back out of the refunded stage.
- **Erasure and deletion.** Writes are skipped for a buyer who asked for deletion or was erased, and for a deal link that is erased, as for the stage. `user.identity_deleted` deletes the Deals as before and marks the deal's `deal_refund_state` rows erased, so no later event writes to them.
- **Held deals** (no Contact yet) are skipped (`deal_held_until_contact`), as for the stage.
- **Modes and allowlist.** Nothing new is allowlisted: the fields are written only by `payment.refunded` and `shop.refund.completed`, and only when that type is in `ZOHO_CRM_ENABLED_EVENT_TYPES` and the mode is `canary` or `live`. In `dry_run` the event is logged and skipped before the CRM sync runs, so nothing is written to Zoho or the ledger.

**Enable order (test/canary):** turn on `user.registered` and run `backfill:crm-users` before any patch-only types (`user.email_verified`, `user.profile_updated`, `bid.first_for_user`) or deal/payment events. Patch handlers retry then dead-letter when the subject has no CRM link yet.

### Website leads and admin conversion

The platform never converts a lead. Clients are created only when an admin converts a lead in Zoho (`ZOHO_CRM_LEAD_CONVERSION_ENABLED` and the Convert Lead call are gone).

**Lead fields.** Every lead the platform creates or updates carries these. "Create only" fields are sent when the platform creates the lead and never again, so an admin's later edit is never overwritten.

| Owners' field | Zoho API name | Source | Written |
| --- | --- | --- | --- |
| Lead Status | `Lead_Status` | `ZOHO_CRM_LEAD_STATUS_NEW` (`New (Unassigned)`) | create only |
| Lead Source (Primary) | `Lead_Source` | `Website` | create only |
| Lead Source (Detailed) | `Lead_Source_Detailed` | product and form: `LAX Account sign-up`, `LAX Bid enquiry`, `LAX Bid private sale enquiry`, `LAX Shop guest <source>: <status>`, `LAX Shop enquiry: <stock code> <link to the work> <title>` (the link is left out when `LAX_ART_PUBLIC_URL` is not set) | every sync |
| Enquiry Type | `Enquiry_Type` | enquiry intent and department (below); sign-ups `General`; Shop guest leads `Prints` | every sync |
| Interest: Artist | `Interested_Artist` | artist named on a private sale enquiry | when known |
| Interest: Collection | `Interested_Collection` | none yet: no form records a stock code | not sent |
| Marketing Opt-In | `Consent_Marketing_Opt_In` | consent recorded with the enquiry or guest checkout; `false` when not given | every sync of a consent-recording form |
| Consent Timestamp | `Consent_Timestamp` (date) | day the opt-in was recorded; only with an opt-in | with an opt-in |
| Consent Source | `Consent_Source` | `Website`; only with an opt-in | with an opt-in |
| Consent wording | `Consent_Wording_Version` | Shop guest checkout wording version | with an opt-in |
| Data Processing Notice Confirmed | `Data_Processing_Notice_Confirmed` | `true` on enquiry and guest checkout forms (they show the notice) | every sync of those forms |

Sign-ups (`user.registered`) record no marketing consent, so no consent fields are sent and the lead is never opted in. `Email_Opt_Out` mirrors the opt-in. Visitor alert sign-ups do not create leads. Lead-only fields are not sent when the person is already a Contact.

Enquiry Type: department `prints`/`editions` is Prints, `corporate` is Corporate, `auction(s)` is Auction; otherwise intent `private_sale_buy`/`buying` is Original, `private_sale_sell`/`selling` is Auction, anything else General.

**Paying buyer.** When a lot is won and paid (`payment.captured`), or a Shop order is paid (`shop.order.paid`), and the person has no Contact yet:

1. Their Lead Status becomes `Qualified`, but only from `New`, `New (Unassigned)`, `Assigned` or `Contacted`. Any other status (`Not Proceeding`, `Meeting Booked`, `Converted to Client`, ...) is left alone.
2. A Note on the lead records the purchase: deal name, amount, date and product.
3. A Task `Paid customer: please convert` is created on the lead, due the next day (London), owned by the lead owner when there is one, else Zoho's default owner.
4. The deal is **held**, not created: no Deal exists without a Contact.

**Held deals.** A held deal is a row in `crm_record_link` (`entity_type = 'deal'`, `zoho_module = '__held__'`) whose fields wait in `held_payload`. The note and task are recorded in the same table (`note`/`task` rows keyed `paid-customer:<deal id>`), so a retry never doubles them. A Contact that already exists (found by link or email) gets its deals directly.

**Release.** The worker re-checks each held deal's lead at most every 15 minutes (ten per tick, oldest check first, `canary` and `live` only): it reads the lead (`GET /Leads/{id}`) and, once `Converted_Detail.contact` is present, links the subject to the new Contact, sets `LAX_Subject_ID` on it and creates the waiting Deals on that Contact (keyed by `LAX_Deal_Key`, so repeating is safe). It also runs when a later sync finds the person's Contact. Polling the lead was chosen over a Zoho webhook because it needs no Zoho workflow, secret or public endpoint, and a missed notice cannot strand a deal.

**Erasure.** Erasing a person also deletes their purchase notes and tasks in Zoho (and empties the recycle bin) and drops their held deals with the stored fields, before the lead itself is deleted.

## Artworks from Zoho Products (inbound)

Zoho CRM **Products** is the catalogue; the artwork register in LAX mirrors it. Zoho owns the catalogue fields (title, artist, medium, dimensions, year, status) and LAX owns the stock code, kind and where a piece is offered. A change to a LAX-owned field in Zoho is never applied: it becomes an open conflict for staff.

Changes arrive two ways and are processed identically:

1. **Notice with a shared secret.** A Zoho workflow rule posts to `POST /webhooks/zoho/artworks` when a Product is created or edited. The API checks the shared secret (`X-LAX-Webhook-Secret`, compared in constant time), stores the notice in `webhook_event` (source `zoho_artwork`, idempotent on Product id and modified time), queues it on the `webhook-events` queue and answers `202`. The worker then reads that Product from Zoho (COQL) and processes it. `modifiedTime` is how two saves in the same minute become two notices; one more than five minutes ahead of the API's clock, or one that is not a time, is refused with `400` and stores nothing. Whether a notice **without** `modifiedTime` is accepted depends on `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME` (api): `accept_missing` (default, the transition window) stores it, keyed per minute as before, and logs `{ alert: "zoho_artwork_notice_missing_modified_time", productId }` at warn level; `required` refuses it with `400`. The Zoho notice routes (artworks, print products, QC) are rate limited per client address and per route at `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE` (api, default `600`, at least `60`), sized for bulk edits (see below).

   **Making `modifiedTime` required (rollout).** Zoho does not retry a refused notice, so a workflow that leaves the field out would lose every notice until the nightly check. Before setting `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME=required`: (1) check the live `LAX artwork notice` workflow body has `"modifiedTime":"${Products.Modified Time}"`; (2) confirm no notice arrived without it for at least a week: no `zoho_artwork_notice_missing_modified_time` warnings, and `select count(*) from webhook_event where source = 'zoho_artwork' and received_at > now() - interval '7 days' and payload->'routing'->>'modifiedTime' is null;` returns `0`. Then switch it and restart the API. Rolling back is setting it to `accept_missing` again. Once it has been `required` in production for a release, the setting and the per-minute fallback in `zohoArtworkNoticeEventKey` can be removed and `ZohoArtworkNoticeRouting.modifiedTime` made required.

   **Bulk edits.** A Zoho mass update sends one notice per record from a few Zoho egress addresses. Notices past the per-minute budget get `429`, which Zoho does not retry. For the catalogue sync the 15-minute incremental check reads every record whose `Modified_Time` changed (below), so nothing is lost, only delayed by up to 15 minutes; for the artwork sync the nightly check covers it. Raise `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE` if bulk edits of more than that are routine.
2. **Nightly check** (02:30 Europe/London, same queue). Reads every Product with `Modified_Time` after the stored watermark. With no watermark it reads all Products: that first pass is the import report. The watermark only moves after a whole pass finishes, and is kept per mode, so switching `dry_run` to `live` starts a fresh full pass.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_ARTWORK_SYNC_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `off` consumes notices and does nothing; `dry_run` records what would happen and changes nothing in the register; `live` creates and updates register records. Not `off` requires the three OAuth values and `WEBHOOK_EVENTS_PROCESS=true`. |
| `ZOHO_ARTWORK_WEBHOOK_SECRET` | api | Shared secret, 32+ characters. Unset, the route answers `503` and stores nothing. |
| `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME` | api | `accept_missing` (default, transition window: a notice without `modifiedTime` is stored per minute and warned) \| `required` (refused with `400`). See the rollout steps above. |
| `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE` | api | Requests per minute per client address and route on the Zoho notice routes (default `600`, minimum `60`). |

**OAuth scopes** the refresh token needs on top of the CRM sync list above: `ZohoCRM.modules.products.READ` (Products and the record image), `ZohoCRM.modules.attachments.READ` (picture attachments), `ZohoCRM.modules.custom.READ` (Artists) and `ZohoCRM.coql.READ`. Generate a new refresh token after adding scopes. Without `ZohoCRM.modules.attachments.READ` no picture is copied and every artwork shows "Still missing: image"; the worker reports the missing scope (see OAuth). The scope each picture endpoint needs is kept in `ZOHO_PRODUCT_IMAGE_SCOPES` (`crm-product-image-gateway.ts`).

**Outcomes.** Each Product in a pass gets one row in `zoho_artwork_sync_outcome` (`run_id`, e.g. `nightly:dry_run:2026-11-03` or `notice:<event key>`): `create`, `update`, `conflict`, `unchanged`, `stale` or `skipped` with a reason (`demo_artist`, `missing_title`, `missing_stock_code`, `invalid_stock_code`, `missing_artist`, `missing_artist_code`, `duplicate_stock_code`, `not_found_in_zoho`, `invalid_modified_time`), plus gaps worth attention (`missing_price`, `missing_medium`, `missing_dimensions`, `artist_code_differs_from_stock_code`) and, for updates, each field's old and new value. Artists whose name starts `DEMO - ` are skipped. New records are created `held`; nothing is listed anywhere automatically.

```sql
-- the import report for a pass
select outcome, reason, count(*) from zoho_artwork_sync_outcome
where run_id = 'nightly:dry_run:2026-11-03' group by 1, 2 order by 3 desc;
```

**Failures.** A failed notice is marked failed on its `webhook_event` row and retried by the queue and the 60 second drain (up to 10 attempts); it then shows on Failed jobs under Integrations as a webhook. A failed nightly check is a failed job on the `webhook-events` queue and shows under background jobs. Data problems on a single Product (no stock code, unknown artist) are `skipped` outcomes, not failures.

**Zoho workflow rule** (Setup, Automation, Workflow Rules, Products):

1. Rule name `LAX artwork notice`; module Products; when a record is `Created or Edited`; condition `All Products`; execute `Every time`.
2. Instant action, Webhook. Name `LAX artwork notice`. URL `https://<api host>/webhooks/zoho/artworks`, method `POST`.
3. Headers: `X-LAX-Webhook-Secret` = the value of `ZOHO_ARTWORK_WEBHOOK_SECRET`.
4. Body type `Raw`, content type `application/json`:
   `{"productId":"${Products.Product Id}","modifiedTime":"${Products.Modified Time}"}`
   (insert both with the merge-field picker so the exact tokens are used). `productId` is always required. `modifiedTime` is required only once `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME=required`; with the default `accept_missing` a notice without it is still accepted. An invalid or future `modifiedTime` is refused with `400` in both modes.
5. Save and activate. Test by editing a Product and checking `webhook_event` for a `zoho_artwork` row.

Roll out in this order: sandbox org with `dry_run`; review the first nightly report; then production with `dry_run`; switch to `live` only after the report is approved.

## Sold in the gallery (inbound)

Gallery staff mark an artwork sold by setting the Zoho Product's `Status` to `Sold`. Zoho is the source of truth: LAX records the artwork as **sold in the gallery** (register `offer_state = 'sold'`, reference `gallery_sale` naming the Product), with no person deciding. The rules are pure, in `packages/artwork-register-contracts/src/sold-in-gallery.ts` (`planGallerySale`, `reopenGallerySale`).

| Where the artwork is | What LAX does |
|----------------------|---------------|
| Not offered or withdrawn | Records the sale. |
| On lax.art | Raises the "Zoho says Sold" item first (payments for the artwork are held from that moment), then records the sale. LAX Shop takes every lax.art listing linked to the Product off sale (unpublished, not archived), audited as `system:shop-scheduler`. |
| In a LAX Bid sale or a private sale | Records nothing yet. The existing "Zoho says Sold, but this artwork is still for sale" item asks staff to withdraw it there; the next pass (notice or nightly) then records the sale. |
| Already sold, however | Nothing. A repeated notice or LAX's own write-back is a no-op. |

**Open checkouts and invoices are held, never cancelled.** The hold is the existing money pause: while the item is open, lax.art checkout and the re-offer steps are refused and a payment that still arrives goes to finance instead of fulfilment. The pause is also on for as long as the register records the gallery sale (`sold` with ref `gallery_sale`), whatever became of the item, so no lax.art money path completes for a work Zoho says Sold; only Reopen lifts it. Once the sale is recorded the item reads "Sold in the gallery: check for an open checkout or invoice" and stays open (it no longer closes by itself) until staff cancel or refund what was open where it lives and press **Dealt with** (`artwork_register.review`, with a recent sign-in), which closes it as `staff_resolved`. If staff earlier said "It is not sold" and Zoho still says Sold, recording the sale closes that overridden item as `replaced` and raises a fresh open one in the same transaction: Zoho wins. Nothing in payments or refunds changed.

**Reopen.** A sale reported by mistake is undone on the artwork's From Zoho record by an Administrator (`artwork_register.reopen_sold`, Administrator only, with a recent sign-in) with a reason. It is refused while Zoho still says Sold, because Zoho wins and the next pass would record it again: change the Status in Zoho first. The artwork returns to Not offered; nothing goes back on sale by itself. A sale made through LAX (lax.art, a Bid lot, a private sale) is never reopened here. While a gallery sale stands, the outbound Status write-back never writes `Sold` back over a different Status staff set in Zoho (`gallery_sale_owned_by_zoho`).

**Mode.** It runs inside the inbound artwork sync and needs both `ZOHO_ARTWORK_SYNC_MODE` and `ZOHO_ARTWORK_LISTING_MODE`: both `live` records sales; otherwise, when neither is `off`, it is a dry run that logs `zoho_gallery_sale_dry_run` and puts `gallerySale: { action: "would_record" }` on the Product's outcome, and changes nothing (the register, the items and lax.art all stay as they are, since LAX Shop only acts on a recorded sale). The nightly pass also sweeps originals Zoho shows as Sold that are held, withdrawn or on lax.art (`zoho_gallery_sale_sweep_finished`).

**Audit.** The register history gains `gallery_sale_recorded` (actor `zoho`) and `gallery_sale_reopened` (actor `staff:<id>`, with the reason); both publish `artwork_register.offer_changed`, so the listing and Status write-backs follow. Reopen and Dealt with also write LAX Admin audit rows. The scheduler's unpublish audit keeps the listing's previous `published_at`, so staff can restore it after a Reopen. Migration 0396 widens the event type and item resolution checks.

## Artwork state to Zoho Products (outbound)

LAX writes the state it owns back to the Zoho Product, and nothing else (Zoho owns the catalogue). The `Status` follows where the artwork is shown, the "Where it is" place LAX Admin draws, not the raw register state:

| "Where it is" place | Zoho `Status` |
|---------------------|---------------|
| Not offered, Draft on lax.art, On lax.art, Draft lot in LAX Bid | `Available` |
| In a LAX Bid sale | `In Auction` |
| In a private sale | `Reserved` |
| Sold | `Sold` |
| Withdrawn | `Withdrawn` |

Withdrawn shows for 30 days after the artwork leaves a place, then the place reads Not offered, so the `Status` returns to `Available` after the window (the nightly pass makes the change, as below). With no record of when it was withdrawn it stays `Withdrawn`.

The stock code is written to `Reference_Stock_Code` when LAX issues one. A stock code that came from Zoho is not sent back, and a stock code edited later in Zoho is a conflict for staff, never overwritten: the writeback sends the code only where the Product holds none (Zoho already holding LAX's code is in sync), and any other code is raised as the same stock code conflict the inbound sync raises (delivery skipped `stock_code_conflict_raised`). A catch-up of `artwork_register.stock_code_assigned` is therefore safe to run: it fills blanks and raises the rest. Residual: the stock code read and the write are not compare-and-set, so a staff edit in Zoho between the read and the update of a Product that was blank at the read can still be overwritten; the window is short, the same class as the Status race below.

The register repository publishes `artwork_register.offer_changed` and `artwork_register.stock_code_assigned` in the same transaction as the change. The worker's `zoho_artwork_writeback` projector has its own cursor and its own `domain_event_delivery` consumer (`zoho_artwork_writeback`), independent of `ZOHO_CRM_SYNC_MODE` and its event allowlist. Failures retry with the shared backoff and then dead-letter in the same delivery ledger as the CRM sync.

Each delivery reads the register's current state (never the event's), then reads the Product from Zoho and skips the write when Zoho already holds the value, so a repeated or late event sends at most one update. After a Status write the register records the value as Zoho's own copy (`catalogue_status`, history event `zoho_writeback_recorded`), so the change coming back through the inbound sync is an `unchanged` outcome, not a Zoho edit. The Status is written only as described under Status ownership below. Updates are sent with `ZOHO_CRM_UPSERT_TRIGGER` (empty by default), so no Zoho workflow fires from LAX's own write.

### Status ownership

Zoho Products is the source of truth for inventory; LAX owns where an artwork is offered. The `Status` is therefore Zoho's to hold, and LAX writes it only when it can account for what Zoho shows. Every path (the register events and the nightly pass) goes through one compare-and-set, `ZohoStatusSync`, which decides with `decideStatusWrite` (`apps/worker/src/integrations/zoho/artwork/status/`).

Per artwork, under its advisory lock, LAX reads the register facts, then the Product's `Status` and `Modified_Time` from Zoho, and decides:

| Zoho `Status` now | LAX does |
|-------------------|----------|
| The value LAX wants | Nothing is sent; the register notes it as last written. |
| Nothing (blank) | Writes it. |
| `Available` | Writes it. |
| The value LAX last wrote (`artwork_register.catalogue_status_written`) | Writes it. |
| Anything else: a `Sold` or `Reserved` set by hand, `In Auction`/`Withdrawn` LAX did not write, or a value LAX does not know | Writes nothing and raises a conflict. |

A Product that Zoho changed after the facts were read (`Modified_Time` later than the read) is left for the next pass, so an older picture never goes over a newer one; an event retries, the nightly pass counts it as stale.

**How strong the compare-and-set is, and what is left.** Zoho's update API takes no precondition (no `If-Match`, no version on a Product), so the write cannot be made conditional on the Status. LAX therefore re-reads the Product (`Status` and `Modified_Time`) immediately before each write and sends only if both equal the read the decision was made on; if either differs, nothing is sent, the outcome is `stale` and the next run re-evaluates from fresh facts. A re-read that no longer finds the Product is a failure that will not pass (`product_not_found`).

**A write that errors.** When the update fails in a way Zoho may still have applied (a timeout or a dropped connection: an error that can be retried), LAX reads the Product once more. If it shows the Status LAX sent, last changed as the integration user (`Modified_By`), the write landed: it is recorded as written (`zoho_status_write_landed_after_error`) and checked as below. Otherwise the error stands and the delivery retries. A refusal Zoho was certain about (such as `INVALID_DATA`) is not re-read.

**Check after the write.** Right after each write LAX reads the Product once more (`Status`, `Modified_Time`, `Modified_By`). Under the artwork's lock only LAX writes the Status, so a different value is someone else's change that landed with or after LAX's update. LAX never puts its own value back. The evidence that someone changed the Product is its `Modified_Time` moving past the re-read the write was sent on:

- **`Modified_Time` did not move** (or Zoho returned none): the read may have been answered from before LAX's update, so it proves nothing. No conflict is raised; LAX logs `zoho_status_write_unverified` (info, not an error) and the next event or nightly pass compares again.
- **`Modified_Time` moved and the value is one compare-and-set would not replace** (anything but blank or `Available`): LAX raises the same "Zoho Status" conflict as above, with both values, and the outcome is a `conflict` marked `changedDuringWrite` (counted under `conflicts`, not `written`).
  - `Modified_By` is a person: logged as `zoho_status_changed_during_write` with that Zoho user id (`cause: staff`).
  - `Modified_By` is the integration user LAX's token acts as: a Zoho workflow or blueprint reacted to LAX's update. It is still never reverted, but it is raised as **Zoho automation changed Status** (`cause: zoho_automation`, log `zoho_status_changed_by_automation`), and LAX Admin's history for the artwork reads "Zoho automation changed the Zoho Status" instead of "Zoho changed". The conflict itself is the same one in the From Zoho queue. The integration user's id comes from `GET /crm/v8/users?type=CurrentUser`, asked only the first time a check finds a change and then kept for the life of the worker (after a failure, asked again at most every 15 minutes). It needs the `ZohoCRM.users.READ` scope; without it (or while Zoho cannot answer) the lookup logs `zoho_integration_user_lookup_failed` and the change is treated as staff's.

What LAX sent is still recorded as last written, so a staff value equal to an older LAX write is not taken for LAX's own next time. If the check cannot read Zoho the write stands (`zoho_status_write_check_failed`) and the next pass compares again.

**Calls and API credits per Status write.** A live Status write costs **3 COQL reads + 1 update**: the read the decision is made on (batched, up to 50 Products per query), the re-read just before the write, the update, and the check after it (one Product each). A write that errors in a way that can be retried (a timeout or a reset) costs one more read: the Product is read again to see whether the write landed. The check after the write is the cost of this detection: one extra COQL read per live write, through the worker's one shared limiter (see **Pacing** under [Stock location](#stock-location-to-zoho-products-outbound)), and none in a dry run or when nothing is sent. The integration-user lookup adds at most one call per worker process. Day to day the volume is small, but at go-live the catch-up of a large artwork backlog (the first live nightly pass, or replayed deliveries) makes those 3 reads + 1 update for every artwork whose Status is written, so check the org's remaining API credits before switching `ZOHO_ARTWORK_WRITEBACK_MODE` to `live` on a large catalogue.

**Residual race:** a staff edit that Zoho applies after LAX's re-read but before LAX's update is overwritten and leaves no trace in `Status`, `Modified_Time` or `Modified_By` afterwards, so it cannot be detected this way; the window is one API round trip. Closing it needs Zoho conditional updates (or reading the record's field history). A dry run only reads once and sends nothing.

**Upgrade backfill.** Migration 0359 seeds `catalogue_status_written` from the latest `zoho_writeback_recorded` event for each register whose value still equals `catalogue_status`, so a Status LAX wrote before the column existed is not mistaken for a staff edit (an `In Auction` LAX wrote and later Sold, or a Withdrawn reaching day 30). Registers with no such event stay empty and are treated as not written by LAX.

A conflict appears in LAX Admin's From Zoho queue as the field "Zoho Status": "Zoho Status is X, LAX would set Y". It records both values and is not applied either way: closing it does not change Zoho. It is closed automatically once LAX and Zoho agree again (staff set the Status to `Available` or to what LAX wants, and the next pass writes or finds it in sync), and the nightly pass raises it again, or keeps the open one, while the difference stands. A conflict is raised once per pair of values.

`catalogue_status` (a Zoho-owned copy, updated by the inbound sync) is deliberately not the compare value: it follows whatever Zoho shows, including a Status staff set. `catalogue_status_written` holds only what LAX sent.

The **nightly pass** (03:00 London, after the listing check in the same job) walks every original and runs the same compare-and-set, so a missed event or a Withdrawn artwork's 30 days running out is repaired where compare-and-set allows and raised or kept as a conflict where it does not. It logs `zoho_status_reconcile_finished` with `checked`, `written` (or would-be, in a dry run), `unchanged`, `conflicts`, `stale` and `failed`, and `zoho_status_conflict` for each conflict. A failure of the Status pass is logged (`zoho_status_reconcile_failed`) and never hides the listing result. It runs whenever `ZOHO_ARTWORK_WRITEBACK_MODE` is not `off`, in that mode (`dry_run` reads Zoho and writes and records nothing, `live` writes): inside the nightly listing job while `ZOHO_ARTWORK_LISTING_MODE` is not `off`, otherwise as its own job, `zoho-status-nightly-check` at 03:15 London.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_ARTWORK_WRITEBACK_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `dry_run` logs the update that would be sent (`zoho_artwork_writeback_dry_run`) and does not call Zoho (the nightly Status check below does read Zoho in a dry run, and writes nothing); its deliveries are recorded as skipped, so changes made during a dry run are not sent on switching to `live` until they are caught up (see [Switching a write-back to live](#switching-a-write-back-to-live-without-losing-changes)). `live` writes. Anything but `off` needs the three OAuth values (the worker refuses to start without them), because the dry run reads Zoho too. |

**Extra OAuth scope** for the refresh token: `ZohoCRM.modules.products.UPDATE`. Generate a new refresh token after adding it. A missing scope shows as failed deliveries. `ZohoCRM.users.READ` is optional: without it a Status change Zoho automation makes during a write is labelled as a staff edit (see Check after the write).

**Wrong-org guard.** With `ZOHO_ARTWORK_WRITEBACK_MODE=live` the worker refuses to start unless `ZOHO_CRM_EXPECTED_ORG_TYPE` (`sandbox` or `production`) is set, and at startup it reads the connected Zoho org and refuses to start if it does not match. This is the same check the CRM sync uses in canary and live; `dry_run` and `off` skip it.

Roll out: sandbox org with `dry_run`; then `live` in the sandbox, [catch up](#switching-a-write-back-to-live-without-losing-changes) and check one Product; then production.

## LAX listing on Zoho Products (outbound)

Staff who work from Zoho see where each original is today, without opening LAX. Four fields on Products, filled by LAX only:

| Field (API name) | Type | Holds |
|------------------|------|-------|
| `LAX_Listing` | picklist | The place, in the "Where it is" words LAX Admin uses, with the Bid sale phase and where a sale was made. |
| `LAX_Listing_Detail` | text (255) | Sale name, lot number and dates, or the private sale reference; empty when there is nothing to add. |
| `LAX_Listing_Link` | URL | The public lax.art page or Bid lot when buyers can see it; otherwise the LAX Admin or LAX Bid admin page. |
| `LAX_Listing_Updated` | date-time | When LAX last changed the listing. Also the ordering guard (below). |

Picklist values, in order: Not offered, Draft on lax.art, On lax.art, Draft lot in LAX Bid, In a LAX Bid sale — upcoming, In a LAX Bid sale — live now, In a LAX Bid sale — ended, In a private sale, Sold on lax.art, Sold in LAX Bid, Sold privately, Sold in the gallery, Sold, Withdrawn. The words come from `packages/artwork-register-contracts` (`lax-listing.ts`, built on `where-it-is.ts`), so LAX Admin and Zoho cannot drift. `Status` is unchanged and keeps its own write-back above.

**Setting up an org.** Create the four fields on Products with the labels LAX Listing, LAX Listing Detail, LAX Listing Link and LAX Listing Updated (Zoho derives the API names above), add the picklist values in the order above, and set field permissions to read-only for every profile except the one the integration user has (and Administrator, who can always change field settings). In the sandbox (`laxintegrationtest`) this is done; plain "Sold" still has to be added to the picklist there in Setup (Zoho stores it without the option, but views and filters only offer listed values). Add the fields to the Products layout.

**When it changes.** The worker's `zoho_artwork_listing` projector (own cursor and delivery consumer) refreshes the artworks an event can move: register moves (`artwork_register.offer_changed`), lax.art listings (`shop.artwork.created`, `shop.artwork.updated`), Bid lots (`lot.created`, `.published`, `.unpublished`, `.attached_to_sale`, `.detached_from_sale`, `.cancelled`, `.voided`, `.ended`, `.returned_to_inventory`) and sales (`sale.published`, `.unpublished`, `.ended`, `.cancelled`). `lot.activated` refreshes every lot of its sale, since the first lot on the block makes the whole sale live now. A nightly pass at 03:00 London (`zoho-listing-nightly-check` on the webhook queue) checks every original and corrects drift: a missed event, a Withdrawn artwork's 30 days running out, an edit in Zoho. A draft sale's start moved by staff is `sale.rescheduled`, which refreshes that sale's lots (a published sale is unpublished to be rescheduled, which `sale.unpublished` and `sale.published` already cover). A sale that starts on its own time raises no event, so every 15 minutes the `zoho-listing-sale-start` queue (its own queue, never the webhook queue) refreshes the lots of still-scheduled sales that started since the last fully successful run; that run's end is kept as a high-water mark in one row of `zoho_listing_sync_run` (`sale-start:high-water-mark`), so a delayed or failed run is made up for by the next, up to 24 hours back. It reads at most 10 pages of 200 artworks and logs `zoho_listing_sale_start_page_cap_reached` if it stops there; the nightly pass covers the rest. A failed run fails the job and does not move the mark. Sentry cron monitor: add `zoho-listing-sale-start` to `SENTRY_MONITOR_SLUGS` and create the monitor (15-minute schedule, about 5 minutes margin); without the entry the job runs unmonitored.

**How it writes.** The event only says what to look at; the listing is worked out from what LAX holds when it is handled. Per batch of 50: take a per-artwork advisory lock, read the facts (register, Bid lot and sale, private sale, and lax.art through LAX Shop's `POST /internal/inventory/art-listings/lookup`), read the four fields from Zoho with one COQL query, and send only the Products that differ in one `PUT /crm/v8/Products`. A repeat sends nothing. The lock means a later writer always reads newer facts; on top of that, a listing whose `LAX_Listing_Updated` is newer than the facts being sent is left alone. Zoho's other fields are never written. Rate limit, circuit breaker and retries are the shared gateway's; a delivery that keeps failing dead-letters as "Zoho artworks (LAX listing)" in Failed jobs. LAX Admin's From Zoho › Last check shows the latest nightly pass, the artworks not written (linked to their records) and how many writes are waiting in Failed jobs.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_ARTWORK_LISTING_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `dry_run` reads LAX, lax.art and Zoho, logs each update it would send (`zoho_listing_dry_run`) and the nightly pass reports it in Last check; `live` writes. Independent of `ZOHO_ARTWORK_WRITEBACK_MODE`. |
| `ZOHO_FULFILMENT_MIRROR_MODE` | worker | `off` (default) \| `dry_run` \| `live`. Mirrors each print group made from an original to Zoho CRM (`Print_Products`, one `Edition_Ledgers` counter) and adds its `LAX-PRT` row to the artwork register. `dry_run` logs what it would write and writes nothing, in Zoho or the register; `live` writes and must pass the org check. Also mirrors each paid order's prints, framing and dispatch (see [Print orders to Zoho](#print-orders-to-zoho-outbound)). |
| `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS` | worker | `off` (default) \| `on`. Whether the Zoho admin has added the open-edition collector share's fields: `Open_Ratio_Collector`, `Open_Ratio_Artist` and `Open_Ratio_LAX` (numbers) on `Print_Products`, and `Held_For_Collector` (number) on `Edition_Ledgers`. `off` neither reads nor writes them; `on` writes an open run's ratio parts and the prints held for the collector and not yet sold. Turn it on only after the fields exist, or the group's COQL read fails with Zoho's invalid-field error. |
| `SHOP_API_INVENTORY_BASE_URL` | worker | LAX Shop's API, for the lax.art lookup. |
| `INVENTORY_MACHINE_CLIENT_ID`, `INVENTORY_MACHINE_CLIENT_SECRET` | worker | The inventory machine pair LAX Shop holds. |
| `LAX_ART_PUBLIC_URL`, `LAX_ADMIN_PUBLIC_URL` | worker | For the link. LAX Bid's comes from `WEB_ORIGIN`. |

Everything is required once the mode is not `off`; `live` also turns on the wrong-org guard. Roll out: sandbox `dry_run`, review Last check; sandbox `live`, [catch up](#switching-a-write-back-to-live-without-losing-changes), check a few Products; production `dry_run`; production `live` with the owner's go, then catch up.

## Stock location to Zoho Products (outbound)

Where an original physically is (LAX Admin › From Zoho › Locations, design: [stock location](../design/stock-location.md) section 5) is written to the Products text field **`LAX_Location`** (255 characters). LAX owns the value and Zoho shows it read-only. It holds the location's name as LAX Admin shows it, with "(retired)" after a retired location, its whitespace collapsed and trimmed (also after the cut to 255), so it compares equal to Zoho's trimmed value and is not sent again. It is empty when no location has been recorded. There is no sub-location: a location is one name from the list. It is separate from `LAX_Listing`, which is the sales place.

**When it changes.** The worker's `zoho_artwork_location` projector has its own cursor and delivery consumer. It handles `artwork_register.location_changed`, which is published for each move and, for every artwork at a location, when that location is renamed, retired or restored. The event only names the artwork. The value is read from LAX when the event is handled: the latest move, through the same store LAX Admin reads. Under the listing's per-artwork advisory lock, the worker reads `LAX_Location` with one COQL query and sends a `PUT /crm/v8/Products` only if Zoho shows something else, so a repeat or a retry sends nothing. Prints are not written. A delivery that keeps failing dead-letters as "Zoho artworks (stock location)" in Failed jobs.

**Nightly drift check.** At 03:30 London, `zoho-location-nightly-check` on the webhook queue checks every original the same way and corrects drift, such as a missed event or a value edited in Zoho. It logs `zoho_location_reconcile_finished` with `checked`, `changed` (or would-be, in a dry run), `unchanged`, `failed` and the first 20 failures. A failed page logs `zoho_location_reconcile_page_failed` and the pass carries on. When the mode is `off` the job is not scheduled, and a repeatable left over from earlier is removed. The result is in the worker log only: unlike the listing (`zoho_listing_sync_run`, shown as Last check), the location pass writes no row that LAX Admin's Sync health reads, and `ZOHO_ARTWORK_LOCATION_MODE` is not recorded in `zoho_sync_health` at start-up (that needs a new column, so a migration; left for a follow-up).

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_ARTWORK_LOCATION_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `off` never calls Zoho. `dry_run` reads LAX and Zoho and logs each update it would send (`zoho_location_dry_run`); its deliveries are recorded as skipped (`dry_run`), and the nightly check fixes them after the switch to `live`. `live` writes. Anything but `off` needs the three OAuth values. Independent of the other Zoho modes. |

**Guards.** `live` counts as writing to Zoho CRM, so it has the same wrong-org guard as the other writers: the worker refuses to start without `ZOHO_CRM_EXPECTED_ORG_TYPE`. Outside `APP_ENV=production` that value must be `sandbox`, and at start-up the connected org must match. **Pacing:** the worker builds one `ZohoCrmGatewayLimiter` per process (`zohoCrmGatewayLimiter` in `create-zoho-crm-gateway.ts`) and every Zoho CRM stack goes through it: CRM sync, artwork sync reads, write-back, Status (both the listing's pass and the standalone nightly), listing, location, fulfilment and QC. They share one 100 ms call spacing and one circuit breaker, so their combined rate against the org's API credits is capped together: each call reserves its slot before it waits, so calls from stacks running at the same time queue 100 ms apart rather than firing together, and a caller whose wait ends after the circuit opened gets the retryable 503 without calling Zoho. One success on any stack resets the shared failure count. Concurrent OAuth token refreshes in a process are single-flight: one request to Zoho, every caller gets its token, and the request gives up after 15 s so a hung refresh cannot stall every caller. An ops script (`backfill:crm-users`, `reconcile-crm-links`) is its own process with its own limiter, alongside the worker's. Product picture calls (`crm-product-image-gateway.ts`), the start-up org check and the integration-user lookup call Zoho outside the limiter, but share the single-flight token. **Grants:** `worker_app` has SELECT only on `artwork_location` and `artwork_location_move` (`WORKER_ARTWORK_LOCATION_READ_TABLES` in `packages/db/src/migrate-roles.ts`, covered by the worker role contract probe). No migration.

**Roll out.** The field already exists in the sandbox. In each org, set it read-only for every profile except the integration user's and add it to the Products layout. Then: sandbox `dry_run` and check the logs; sandbox `live` and check a few Products; production `dry_run`; production `live` with the owner's go.

## Print orders to Zoho (outbound)

Staff fulfil print orders in LAX Admin (pick, confirm, allocate the edition number, frame, dispatch). Each step is mirrored to Zoho CRM, one way, so Zoho is complete for reporting. It runs in the `zoho_fulfilment` consumer with the print group mirror and under the same `ZOHO_FULFILMENT_MIRROR_MODE`.

**Where print groups and SKUs come from today.** LAX makes them, from LAX Shop's prints listings; nothing reads them back from Zoho.

- *Print Product Groups.* The print group mirror (`print-group-mirror.ts`) creates or updates the group's `Print_Products` record, keyed on `Print_Group_ID` (the original's stock code as `LAX-PRT-…`), with `Total_Edition_Quantity`, `Collector_Allocation`, `Artist_Allocation`, `LAX_Allocation` (numbered runs only: an open run's are left as Zoho holds them), `Edition_Type` and `Linked_Original_Artwork` from the main-run listing (`plan-print-group.ts`), and, for an open run with `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS=on`, its ratio in `Open_Ratio_Collector` / `Open_Ratio_Artist` / `Open_Ratio_LAX` (parts, not counts). It creates or updates the group's one `Edition_Ledgers` record (`LAX_Mirror_Key`, `Linked_Print_Product_Group`, `Total_Edition`, and for an open run with the switch on `Held_For_Collector`: prints LAX holds for the collector while the original is unsold and has not sold, 0 once it has), and then issues the group's `LAX-PRT` row in the artwork register, keyed to the `Print_Products` record id. When one of those fields in Zoho differs from LAX, LAX overwrites it on the next event; fields LAX does not fill, and fields for which LAX has no value, are left as Zoho holds them.
- *Print SKUs.* The order mirror creates or updates `Print_SKUs` records (table below), keyed on `SKU`, which LAX builds from the listing and the print sold: `LAX-PRT-{group}-{SIZE}-{PAPER}-{FRAME}-{ALLOC}` (`buildPrintSku` in `@auction/artwork-register-contracts`). LAX Shop uses the same SKU.
- *The other way.* No LAX code reads `Print_Products`, `Edition_Ledgers` or `Print_SKUs` into LAX, except to find the record to update, and the catalogue-master dry run below, which reads `Print_Products` and only reports. The inbound artwork sync reads `Products` only, and the Status writeback leaves a print group alone (`print_group_not_a_product`).

**Owner decision (2026-11-19): Zoho becomes master for prints.** Print groups, the SKUs a group may be sold as, and the edition size move to Zoho; LAX keeps edition numbers, stock, orders and the `LAX_*` fields. The design and migration are in [Zoho CRM as catalogue master](../design/zoho-catalogue-master.md). Until that work ships, this section describes the code as it is, and the behaviour is unchanged. For the cut-over the print group half can be put in shadow on its own (`ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`, [Catalogue master: cut-over](#catalogue-master-cut-over-migration-shadow-and-rollback)), while the order half stays live. After the flip the order mirror also keeps each run's `LAX_*` sale facts, its own ledger (companion runs included) and `Held_For_Collector`, and checks SKUs against the run's Zoho offer: [Catalogue master: the order mirror](#catalogue-master-the-order-mirror) (`ZOHO_ORDER_MIRROR_CATALOGUE_MODE`, off by default).

**When it runs.** On `shop.order.paid`, `shop.edition.sold`, `shop.edition.released`, `shop.print.pack_confirmed`, `shop.print.swapped`, `shop.framing.status_changed` (a framing task moving in LAX Admin), `shop.fulfilment.status_changed` and `shop.fulfilment.dispatched`. The order is taken from the payload's `orderId` (these events are raised on the order, a line or the fulfilment). Each event runs the same pass over the order as LAX and Zoho hold it then, and writes only what differs: a repeated, late or out-of-order event writes nothing stale, and a status is only ever moved forward, so a step staff took in Zoho is never pulled back. A status Zoho holds that LAX does not rank (one staff added to the picklist, such as a QC step) is left as it is and logged (`order mirror leaves a status it does not rank; add it to the rank table`), since LAX cannot tell whether moving it would be forward or back. Unpaid orders and prints of an original outside the register are skipped.

| Zoho module | One per | Matched on | LAX writes |
|-------------|---------|------------|------------|
| `Print_SKUs` | SKU | `SKU` | `SKU`, `Linked_Print_Product_Group` (the group's `Print_Products` record), `Size`, `Paper`, `Frame`, `Allocation_Bucket`, `Edition_Type`. Shared by every order of that SKU; never deleted on a refund. |
| `Edition_Ledgers` | print group | `LAX_Mirror_Key` (`group:{code}`, made by the group mirror) | `Assigned_To_Client`, `Assigned_To_Artist`, `Assigned_To_LAX`: the main run's prints sold on paid orders and not released, by holder; `Print_Sold`: their total. Proofs are not counted. A refund lowers them on the next event for the order. |
| `Print_Products` | print group | `Print_Group_ID` (made by the group mirror) | `Print_Sold`, a checkbox in Zoho: ticked while any of the main run is sold (the ledger's `Print_Sold` is above 0), cleared when refunds bring it back to 0. It is read back and compared as a boolean, and a box Zoho answers null for counts as unticked, so `dry_run` and `live` plan no write when Zoho already agrees. |
| `Framing_Jobs` | frame sold | the order-reference field, `{order reference}/{framing line id}` | `Linked_Print_SKU`, `Edition_Assigned` (`ED 07/25` for a numbered print, else the label at payment, such as `AP 2/3`), `Status`, and the framing details (option, frame, mount, glazing, hanging, lead time, due date) in the framing-spec field. |
| `Dispatch_Fulfilments` | order | the order-reference field, the order reference (`LAX-S-10482`) | `Status`, `Courier`, `Tracking_Number`, and in the prints field each print in the parcel: its SKU and edition (`LAX-PRT-…-A3-HAH-UNF-COL ED 07/25`; an open edition or proof by its label at payment, such as `AP 2/3`). Refunded prints drop off the list. |

The prints field is how Zoho knows which print, and which number, left in which parcel. It is written with the dispatch record, so from the first pick; an order kept in LAX storage has no dispatch record and so no list in Zoho. Courier, tracking number and the prints list are LAX's: one blanked or corrected in LAX Admin is cleared or corrected in Zoho too.

New records are written as a keyed upsert (`SKU`, the order-reference field), so two deliveries of one order (or two orders of a new SKU) running at once converge on one record instead of the second being refused as a duplicate. This needs those fields unique in Zoho (below).

The SKU's parts come from the prints listing: the size when the sheet text starts with `A1`–`A4`; the paper as its code or as one paper name (cotton, baryta, Hahnemühle, Munken); the frame from the frame sold with the print (black wood `FRB`, white wood `FRW`, natural oak `FRN`), else the listing's frame code, else `UNF`; the holder from the edition (`COL`, `ART`, `LAX`). Nothing is guessed: a part that does not map (or an edition the artist framed, described in words) fails the order with the line and the reason, after the order's other lines are written, and the delivery dead-letters for staff to correct the listing and replay. It is failed once, on `shop.order.paid` (or `shop.print.swapped`, for the swapped print): the order's later steps (pick, dispatch, refund) still mirror what they can, log the unmapped line as a warning (`order mirror: prints still not mirrored, already failed for staff`) and, when they write nothing, end as skipped `order_prints_not_mirrored`, so Failed jobs holds one entry per order rather than one per step. A refunded print's SKU is not worked out at all.

A frame is mirrored for its own sake: when its print has no SKU in Zoho (an original outside the register, or a part that does not map and fails the order for staff to fix), the job is still written, without `Linked_Print_SKU`. In `dry_run`, a job whose SKU does not exist yet is logged with `pendingFields: ["Linked_Print_SKU"]`, because the link needs the SKU's id.

Statuses. Framing task: queued → Queued, framing → In Progress, framed → Framed, completed → Complete, cancelled (or the print or frame refunded) → Not Required; a job is never created only to say Not Required. Zoho's QC steps (QC Pending, QC Passed, Rework Required) are left to staff in Zoho; LAX only moves past them (Complete, Not Required). Fulfilment: a print picked while in production → Pack Prep, awaiting dispatch or ready for collection → Ready, in transit → Dispatched, delivered or collected → Delivered; nothing is made before a print is picked, nor for LAX storage or a cancelled fulfilment. In Transit is left to staff in Zoho; LAX only moves past it (Delivered). A status nobody has set (`-None-`) is filled in. The return path is [Quality checks from Zoho](#quality-checks-from-zoho-inbound).

**Retries.** The group's `Print_Products` record and its ledger come from the print group mirror; while they are missing in `live` the delivery retries with backoff, then dead-letters as "Zoho fulfilment" in Failed jobs: the same delivery runner, backoff, dead-letter ledger and metrics as the print group mirror. Zoho refusing a record for its data is not retried. Rate limit, circuit breaker and token handling are the shared CRM gateway's. In `dry_run` nothing is written; each create or update it would make is logged (`order mirror would create, nothing written` / `order mirror would update, nothing written`) with the module, record id and exact fields.

**What is read.** Only the columns in `WORKER_SHOP_ORDER_FULFILMENT_READ_COLUMNS` (`packages/db/src/migrate-roles.ts`): the order's reference and paid date, its print and framing lines, the edition, the listing's run and sheet, the framing task's status and due date (not its assignee), and the fulfilment's status, courier and tracking number. No buyer name, address or contact is read or sent. The frame sold is read from the line's snapshot, which also holds its price (granted to the worker for invoicing already); only the frame is taken from it, and no price is sent.

**Calls per event.** Each event re-reads the order: per distinct original one register lookup, per group one `Print_Products` and one ledger read, per distinct SKU one read, and one dispatch read, each once per pass however many prints share them. Pending deliveries for the same order are not collapsed; at today's volume that is well within the shared COQL credit.

**Before `live`: fields the owners add.** `Framing_Jobs` and `Dispatch_Fulfilments` have no field that names the LAX order, `Framing_Jobs` has none for the framing details, and `Dispatch_Fulfilments` none for the prints in the parcel. In each org (sandbox first), an admin adds:

| Module | Field label | Type | API name (default) | Set by |
|--------|-------------|------|--------------------|--------|
| `Framing_Jobs` | LAX Order Ref | Single line, **unique**, read-only except for the integration user | `LAX_Order_Ref` | `ZOHO_FULFILMENT_ORDER_REF_FIELD` |
| `Framing_Jobs` | LAX Framing Spec | Single line (255) or multi-line | `LAX_Framing_Spec` | `ZOHO_FULFILMENT_FRAMING_SPEC_FIELD` |
| `Dispatch_Fulfilments` | LAX Order Ref | Single line, **unique**, read-only except for the integration user | `LAX_Order_Ref` | `ZOHO_FULFILMENT_ORDER_REF_FIELD` |
| `Dispatch_Fulfilments` | LAX Prints | Multi-line (small), read-only except for the integration user | `LAX_Prints` | `ZOHO_FULFILMENT_FRAMING_SPEC_FIELD` | worker | API name of the framing-details field above. Default `LAX_Framing_Spec`. |
| `ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD` |

Also mark `Print_SKUs.SKU` unique (the mirror finds SKUs by it and upserts on it; Zoho only matches an upsert on a unique field), check `Edition_Ledgers.LAX_Mirror_Key` exists (the print group mirror needs it too), check `Edition_Ledgers.Print_Sold` is a number field (it holds the run's prints sold) and `Print_Products.Print_Sold` a checkbox (any print of the run sold); Zoho CRM is the catalogue master, so LAX writes each in the type Zoho holds, and check the `Dispatch_Fulfilments.Status` and `Framing_Jobs.Status` picklists: values other than those named above are left alone by LAX, so add any that should rank to `DISPATCH_RANK` or `FRAMING_RANK` (`plan-order.ts`). If Zoho gives a field another API name, set the variable to it (letters, digits and `_` only; it is used in COQL). Until the field exists, `dry_run` fails the order's reads with Zoho's invalid-field error, which is the check that they are missing. LAX never creates Zoho fields.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_FULFILMENT_ORDER_REF_FIELD` | worker | API name of the order-reference field above. Default `LAX_Order_Ref`. |
| `ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD` | worker | API name of the prints field above. Default `LAX_Prints`. |

Roll out: add the fields in the sandbox; sandbox `dry_run` and read the logged writes for a few orders, including a refunded and a framed one; sandbox `live` (the org check refuses anything but `ZOHO_CRM_EXPECTED_ORG_TYPE`); production fields, `dry_run`, then `live` with the owner's go.

## Catalogue master: inbound print sync (dry run)

Design: [Zoho CRM as catalogue master](../design/zoho-catalogue-master.md), PR 2 of section 8. Zoho becomes the master for print runs (`Print_Products`) and the originals' identity conventions; until the migration and flip (PR 3) this sync **only reports**. In `dry_run` it reads Zoho and LAX and records what LAX would do. **It writes nothing to Zoho, to the artwork register or to LAX Shop**: no stock code is issued, no `Print_Group_ID`, `LAX_Run_Ref`, `LAX_Sync_State` or `LAX_Sync_Issue` is written, and no listing or ledger is made. Today's outbound print group mirror (above) is unchanged.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_PRINT_CATALOGUE_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `off` consumes print notices and never calls Zoho. `dry_run` reports. `live` applies (the flip, PR 3b: see [Catalogue master: the flip](#catalogue-master-the-flip-live-sync-holds-freeze)). Not `off` requires the three OAuth values and `WEBHOOK_EVENTS_PROCESS=true`. |
| `ZOHO_PRINT_CATALOGUE_ALLOWLIST` | worker | Comma-separated Zoho record ids (`Print_Products`, and `Products` for the stock codes LAX issues), the canary of the live switch (design 4.3 step 9). Live with a list, only the records on it are applied; the rest are reported as `dry_run`. Empty and live: every record is applied. In dry run each reported run says whether it is on the list (`detail.allowlisted`). |
| `ZOHO_CRM_DAILY_CREDIT_ALLOWANCE` | worker | The org's daily Zoho CRM API credit allowance (default `50000`; set the org's real figure from Zoho's Developer Space). |
| `ZOHO_CATALOGUE_CREDIT_FLOOR_PERCENT` | worker | The credit floor as a share of that allowance (default `20`). |
| `ZOHO_PRINT_PRODUCTS_WEBHOOK_SECRET` | api | The print notice's own shared secret, 32+ characters, not the artworks one. Unset, `POST /webhooks/zoho/print-products` answers `503` and stores nothing. |

**Three ways in, one path per record.**

1. **Notice.** A Zoho workflow rule `LAX print notice` (module `Print_Products`, `Created or Edited`, condition excluding the integration user) posts `{"recordId":"${Print_Products.Id}","modifiedTime":"${Print_Products.Modified Time}"}` to `POST /webhooks/zoho/print-products` with `X-LAX-Webhook-Secret` = `ZOHO_PRINT_PRODUCTS_WEBHOOK_SECRET`. Both fields are required on this route from the start (no workflow sends it yet); a `modifiedTime` more than five minutes ahead of the API's clock is refused with `400`; the route is rate limited per client address (`ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE`). Stored in `webhook_event` (source `zoho_print_product`, idempotent on record id and modified time) and queued. Artwork notices (`zoho_artwork`) are also read by the catalogue dry run, after the artwork sync has handled them; a failure there never fails the artwork notice.
2. **Incremental check, every 15 minutes** (`zoho-catalogue-incremental-check`, on its own `zoho-catalogue-sync` queue). Per module (`Products`, `Print_Products`), COQL from the watermark **less a 5-minute overlap** (`CATALOGUE_WATERMARK_OVERLAP_MS`), oldest first, pages of 200. It waits for the first nightly pass to set the watermarks, so the first full read runs at night.
3. **Nightly full pass, 02:30 Europe/London** (`zoho-catalogue-nightly-check`, same queue). Reads every record of both modules, sets the watermarks, then looks for deleted runs (below).

**No gap at the boundary.** Every read is keyed by `(Modified_Time, id)`, never offset: the first page is `where Modified_Time >= '<from>' order by Modified_Time asc, id asc limit 0, 200`, and every later page reads strictly after the last record returned, `where (Modified_Time > '<t>' or (Modified_Time = '<t>' and id > '<id>')) order by Modified_Time asc, id asc limit 0, 200`. A record staff save or delete while a pass reads leaves its key; every other record keeps its key, so none can shift past the cursor, and a saved record is read again at its new time. Any number of records in one second page the same way, by id, so there is no 2,000-record limit. The watermark (`zoho_catalogue_sync_state`) moves only forward, to the newest `Modified_Time` the pass actually processed; a pass that stops early (credit floor, failure) keeps what it processed. A record saved later in that same second, or one Zoho's COQL index shows late, is inside the next check's overlap.

**Each record version is assessed once.** `zoho_catalogue_sync_record` keeps, per record, the newest `Modified_Time` assessed. The incremental check and the notices skip a version already assessed (the overlap and a notice for a save the check already read cost a read, not a second outcome); a newer save is assessed. The nightly pass assesses every record whatever its version, because LAX's side (sales, the listing) can drift without a Zoho edit. Each record is assessed in the order it is read; there is no live write in PR 2, so a repeat could only repeat a report row.

**Deleted runs.** The `LAX print notice` rule fires on create and edit only, so a deletion sends nothing. Every record a pass reads is marked seen in `zoho_catalogue_sync_record`, with the run's original, role, size and paper. After a nightly pass that read `Print_Products` to the end, every run seen before but not in this pass and not yet marked gone is checked once with Zoho by id (one read each, at most 200 a night, paged by id with a cursor; `{ alert: "zoho_catalogue_deleted_backlog" }` if more). Each run checked leaves that set (gone, or seen again), so a larger backlog is confirmed over the next nights, and runs already gone never take a place in it. If Zoho no longer has it, it is marked gone and judged on its own listing's sales (a companion on the companion's, from the facts last read): with editions or orders it is a `run_deleted_with_sales` hold, reported every night until it is restored (seen again); without, it is reported once as `skipped` / `not_found_in_zoho`. Nothing is deleted in LAX. A run deleted before the first nightly pass was never seen by the sync and is not reported. A print notice for a record Zoho no longer has is judged the same way.

**Before a pass** it reads one `Print_Products` id. If Zoho refuses for a missing scope or permission, the pass stops as `scope_missing` and the scope (`ZohoCRM.modules.custom.READ`) is reported through scope health (log `{ alert: "zoho_scope_missing" }`, `auction_worker_zoho_missing_scope`, `zoho.missingScopes` in the worker's readiness). A later success clears it.

**Credit floor.** The gateway's last `X-API-CREDITS-REMAINING` is checked before and after each page. Below `allowance × percent` (default 10,000 of 50,000) the pass stops as `stopped_credit_floor` and logs `{ alert: "zoho_catalogue_credit_floor" }`; notices are still handled.

**What it reports.** One row per record in `zoho_catalogue_sync_outcome` (`run_id` `incremental:dry_run:<minute>`, `nightly:dry_run:<date>` or `notice:<event key>`), with the `module`, the `code` the record has or would get, the `outcome`, a `reason`, every hold (field, reason, Zoho value, LAX value, `waits_for`, message) and a `detail`:

- **Print runs** (`assessPrintRun`): `hold` when any rule of design 3.1 holds the record (`printRunHolds` from `@auction/artwork-register-contracts`; `detail.laxSyncIssue` is what `LAX_Sync_Issue` would say); `create` on a run's first import (a main run without its register row, a companion without `LAX_Run_Ref`), with `detail.wouldIssue`: the `Print_Group_ID` (main), the `LAX_Run_Ref`, the `Edition_Ledgers` key (`group:` or `run:`), the register row and whether an existing LAX Shop listing would be linked; `update` with each Zoho-owned field that differs from the LAX Shop listing (name, edition type, numbered plan, size, paper, base price); `unchanged`; `skipped` (`invalid_modified_time`, `original_stock_code_unusable`, `not_found_in_zoho`). A run deleted in Zoho with sales in LAX is a `run_deleted_with_sales` hold. LAX's side is read from the register and, by column grant (`WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS`), the LAX Shop listing (plan, size, paper, price, price floor) and its paid, unreleased prints (first sale, highest number, prints per holder). LAX Shop keeps no list of offered frames or open-ratio parts yet, so the frame-in-use holds and open-ratio comparisons arrive with PR 3.
- **Originals** (`assessOriginal`, the owners' conventions, design 10.4): the sync reads `Collection_Code`. A new Product with a **blank** `Reference_Stock_Code` is a `create` with `reason = would_issue_stock_code` and the code LAX **would issue** (`nextStockCode` from the artist's registry code, `Collection_Code` and the registration year, after the highest number in the register and any this pass would already issue), instead of the artwork sync's `missing_stock_code`. A **typed** code on a new Product is a `stock_code_typed` hold. No or an unregistered `Collection_Code`, an artist the registry does not know, and a change of `Artist` or `Collection_Code` after the code is issued are holds. Originals already in the register are compared as the artwork sync does; a `Reference_Stock_Code` that differs from the code LAX issued is an `identity_code_conflict` hold (the identity never changes in Zoho, design 3.1 "Keep LAX's"), never "would update". Until the registries are stored (PR 3 backfills them), the registry is derived from the codes already in the register. The artwork sync itself is unchanged.

**Last check.** Each incremental and nightly pass has a row in `zoho_catalogue_sync_run` (status `finished`, `stopped_credit_floor`, `scope_missing` or `failed`, records read per module, credits left). LAX Admin's From Zoho › Last check shows the newest of each, under "Print runs and originals from Zoho": the counts per outcome, why records would be held or left out, and the codes LAX would issue. A failed pass is also a failed job on the `zoho-catalogue-sync` queue. The passes have their own queue (concurrency 1) so a long nightly pass never delays inbound webhooks on `webhook-events` (Stripe, Postmark, Xero, Zoho notices); a failed run is not retried, the next one reads from the watermark.

**Retention.** `zoho-catalogue-retention` (04:15 London, same queue) deletes outcome rows older than 30 days and pass rows older than 90 days, in batches of 5,000 (at most 100 batches a run). The newest pass of each kind and its outcomes are always kept, so Last check never goes blank. The watermarks and `zoho_catalogue_sync_record` (one row per Zoho record, bounded by the catalogue's size) are never purged. While the mode is `off` nothing is scheduled; rows left from an earlier dry run stay until it is turned on again or are dropped with the rollback.

**Alerts** (worker log, for the integration owner, and metrics): after each nightly pass `{ alert: "zoho_catalogue_nightly" }` with holds per module, the oldest held change and drift (`update` outcomes) per module, at warn level when any is not zero; `{ alert: "zoho_catalogue_reconcile_lag" }` when no 15-minute check has finished for over an hour (the last-success gauge is seeded from the store at start-up, so a restart does not read as lag); `{ alert: "zoho_catalogue_credit_floor" }`. Gauges: `auction_worker_zoho_catalogue_holds{module}`, `auction_worker_zoho_catalogue_oldest_hold_age_seconds`, `auction_worker_zoho_catalogue_drift{module}`, `auction_worker_zoho_catalogue_last_incremental_success_timestamp_seconds`, `auction_worker_zoho_catalogue_credit_floor_stopped`.

**Grants.** `worker_app` gets INSERT, SELECT, UPDATE on the four `zoho_catalogue_sync_*` tables, and DELETE on `zoho_catalogue_sync_outcome` and `zoho_catalogue_sync_run` only, for the retention purge (`WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES`); it never deletes the watermarks or the ledger. It also gets column SELECT on the listing columns above. `shop_app` reads the outcomes and passes for Last check; the Bid API is denied all four (migration 0411).

**Turning on the dry run in the sandbox** (`laxintegrationtest`, the test environment):

1. Zoho admin creates the `Print_Products` and `Products` fields of design section 6 in the sandbox, at least `Run_Role`, `Main_Print_Run`, `Open_Ratio_*`, `Print_Size`, `Print_Paper`, `Frames_Offered`, `Base_Price`, `LAX_Run_Ref` and `Collection_Code` (the COQL reads them; a missing field fails the pass as `failed` with Zoho's message).
2. Confirm the refresh token has `ZohoCRM.modules.custom.READ` and `ZohoCRM.coql.READ` (the first pass reports `scope_missing` otherwise).
3. Set a 32+ character `ZOHO_PRINT_PRODUCTS_WEBHOOK_SECRET` on the API, and create the `LAX print notice` workflow rule above with it.
4. Set `ZOHO_PRINT_CATALOGUE_MODE=dry_run` on the worker (with `WEBHOOK_EVENTS_PROCESS=true`), optionally `ZOHO_PRINT_CATALOGUE_ALLOWLIST`, and the org's `ZOHO_CRM_DAILY_CREDIT_ALLOWANCE`. Restart the worker.
5. Seed in Zoho: an original whose Product is in the register, its main run and a companion run in another size; a run with a broken plan (to see a hold); an original with a blank `Reference_Stock_Code` and a `Collection_Code` (to see the code LAX would issue). Edit a run to send a notice, or wait for the nightly pass at 02:30.
6. Read From Zoho › Last check, or `select module, outcome, reason, code from zoho_catalogue_sync_outcome where run_id like 'nightly:dry_run:%' order by recorded_at desc;`. Nothing in Zoho or LAX changes.

## Catalogue master: cut-over (migration, shadow and rollback)

Design: [Zoho CRM as catalogue master](../design/zoho-catalogue-master.md), PR 3 of section 8 ("Migration script, flip and revert"), sections 4.2 to 4.4. PR 3 ships in three sequential parts, along the row's seams:

1. **This part (3a): the migration and its rollback before the flip.** `zoho:catalogue-master-migrate` (dry run, apply, open conversion), the group mirror's shadow (`ZOHO_PRINT_GROUP_MIRROR_MODE`), superseded group deliveries closed, and `zoho:catalogue-master-revert` for the rollback between apply and the flip (step 5 to 9 of 4.3: the open conversion put back and the re-mirror).
2. **3b: the flip** (see [the flip](#catalogue-master-the-flip-live-sync-holds-freeze)). The live inbound print sync behind `ZOHO_PRINT_CATALOGUE_MODE=live` and the allow-list (register row, `Edition_Ledgers` for main and companion runs, the LAX Shop listing fields, `Print_Group_ID`, `LAX_Run_Ref`, the `LAX_*` limits, `LAX_Sync_State` and `LAX_Sync_Issue`), the hold store and its LAX-side re-check hook (3.3), the LAX Shop freeze (`PRINT_CATALOGUE_MASTER`), LAX issuing originals' stock codes live, and the revert after the flip (Zoho's edits copied into LAX first).
3. **3c: the order mirror.** SKUs checked against the run's offer, and `LAX_First_Sale`, `LAX_Allocated_*`, `LAX_Highest_Number_Allocated`, `Held_For_Collector` and companion ledgers kept current from orders.

**Nothing changes on deploy.** Both scripts default to the dry run, the shadow is off (`follow`), and nothing runs on a schedule: each step below is a person running a command.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_PRINT_GROUP_MIRROR_MODE` | worker | `follow` (default): the print group half of the fulfilment mirror (the `group` events `shop.editions.allocated`, `shop.artwork.updated`) runs in `ZOHO_FULFILMENT_MIRROR_MODE`, as before. `dry_run` with `ZOHO_FULFILMENT_MIRROR_MODE=live`: the **shadow** of 4.3 step 3. It still hears every group event, writes nothing to Zoho or the register, and logs field by field what it would have written next to what Zoho holds (`print group planned, nothing written`, `wouldWrite: { Total_Edition_Quantity: { lax: 24, zoho: 20 } }`); the differences are Zoho's edits. Its deliveries are skipped with their own reason, `shadow_zoho_master` (not `dry_run`, so Sync health tells the shadow apart from a mirror not switched on; LAX Admin's "Mirrored to Zoho" reads it as nothing to send). The order half (`Print_Sold`, `Print_SKUs`, ledger counters, framing, dispatch) keeps its own mode. It cannot turn a mirror on: with `ZOHO_FULFILMENT_MIRROR_MODE` off or `dry_run` it changes nothing. |

**What the scripts check is the running worker, never the shell they run in.** Each worker reports, from the loop that delivers the group events, the modes it runs with (the print group mirror's effective mode `off`, `dry_run`, `shadow` or `live`, the fulfilment mode and `ZOHO_PRINT_CATALOGUE_MODE`) to `zoho_catalogue_cutover_worker`, once a minute. The apply and the revert read the workers that reported in the last 5 minutes: with none, or with any in the wrong mode, they are refused and say which instance. A worker restarted into another mode is a new instance; the old one's report drops out 5 minutes after it stopped, so wait that long after a restart if the refusal names it.

### `zoho:catalogue-master-migrate`

`pnpm --filter @auction/worker zoho:catalogue-master-migrate [--dry-run | --apply] [--csv <path>]`, in the worker's environment (its Zoho OAuth values and `DATABASE_URL_WORKER`). It reads every LAX Shop main and companion run made from an original (by column grant, below) and every `Print_Products`, `Edition_Ledgers` and `Print_SKUs` record (COQL paged by id, 200 a page), matches them on the keys of 4.1 (the register row's record, `Print_Group_ID`, the original's link for a main run; `LAX_Run_Ref`, or a companion of the same original, size and paper, for a companion) and gives each run one class (`classifyMigrationRun` in `@auction/artwork-register-contracts`):

| Class | Meaning | `--apply` writes |
|-------|---------|------------------|
| `matched` | One record by every key, Zoho-owned fields agree | Links the register `LAX-PRT` row if missing; refreshes LAX-owned limits that moved (a sale during the freeze) |
| `matched_fill` | Matched, with blanks LAX fills | The blank fields only: `Name`, `Run_Role`, `Main_Print_Run`, `Print_Size`, `Print_Paper`, `Frames_Offered`, `Base_Price`, `Proofs_*`, `Print_Group_ID`, `LAX_Run_Ref`, `LAX_First_Sale`, `LAX_Highest_Number_Allocated`, `LAX_Allocated_*`, `LAX_Price_Floor`; a missing ledger is created |
| `matched_open_convert` | A matched open run whose numbered fields hold edition-row counts | Blanks `Total_Edition_Quantity` and the three allocations, writes `Open_Ratio_*` from LAX's ratio (an old 70 / 30 split as 0 / 70 / 30: nothing re-divided, no print changes holder), blanks the ledger's `Total_Edition` and writes its actuals and `Held_For_Collector` |
| `matched_differs` | A Zoho-owned field differs and is not blank (both values listed), or a different `LAX_Run_Ref` | Nothing: settle it in Zoho |
| `lax_only` | No record (every companion on the first apply) | Creates it, keyed on `Print_Group_ID` (main) or `LAX_Run_Ref` (companion; `Main_Print_Run` set to its main run's record), with its ledger (`group:` or `run:` key); a new main run's register row is issued, keyed to the new record |
| `zoho_only` | A record no LAX run claims | Nothing; adopted by the inbound sync after the flip if valid |
| `ambiguous` | Several records for one run, or a matched record of another group | Nothing: merge in Zoho |
| `blocked` | Several main runs, original not in the register, unusable stock code, no recorded plan, size, paper or frames with no code (a frame described in words), two runs of one original with one size and paper, a register row pointing at a missing record, a companion whose main run is not settled | Nothing: fix in LAX. Each line says what to do (`detail.actions`): for `frames_not_coded`, set a frame code (`UNF`, `FRB`, `FRW` or `FRN`) on the listing's print frame, or offer a catalogue frame. One blocked run refuses the whole apply |

LAX's values: the size and paper are read as their codes from the listing's text (`A3 (29.7 x 42 cm)` is `A3`, `Hahnemühle` is `HAH`), as the order mirror does; the frames by the same rule as the SKUs the order mirror sells (`listingFrameSkuCode` and `catalogueFrameSkuCode` in `@auction/artwork-register-contracts`): the listing's own frame code whatever its framing mode, else `UNF` (never for a listing only sold framed, and none for an edition the artist framed and described in words), plus the frame of each active framing option offered on it; the price and floor in pounds; the limits from the paid, unreleased prints (first sale as the London day, highest number, prints per holder).

Also reported, one line each: Zoho records no run claims (`zoho_only`), ledgers no run claims (`ledger_orphaned`), runs with no ledger (`ledger_missing`), SKUs sold in LAX with no `Print_SKUs` record or with no code (`sku_missing_in_zoho`), SKUs whose parts are outside their run's offer as it will be seeded (`sku_outside_offer`), SKUs recorded twice (`sku_duplicate`), open groups whose numbered fields hold counts (`open_group_numbered_fields`: Zoho reports and custom views that read those fields on open groups must be repointed at `Edition_Ledgers` by the Zoho admin), and record names that differ from the listing's title (`zoho_name_differs`: Zoho has always owned the name; it reaches the listing after the flip).

**Dry run** (the default): writes nothing to Zoho, the register or LAX Shop. Records the report in `zoho_catalogue_migration_outcome` under run id `migrate:dry_run:<time started>` and the run in `zoho_catalogue_migration_run`, and prints the summary: counts per class and finding, `settled` (only `matched`, `matched_fill`, `matched_open_convert`, `lax_only`, `zoho_only`), `verified` (only `matched` and `zoho_only`, with no write pending), `matchedWithLaxRefresh` (`matched` runs that still carry a write of LAX-owned fields, such as limits a sale moved during the freeze, also marked `detail.laxRefresh`; `verified` stays false until an apply writes them) and the group deliveries still open. `--csv` writes the run's lines as CSV (a cell never starts like a spreadsheet formula).

**Apply** runs one at a time: it holds the cut-over lock (a Postgres advisory lock on its own connection, freed when it ends or its process dies), and another apply or a revert apply started meanwhile is refused, writing nothing. A run a dead process left `running` is marked `failed` by the next one. The apply classifies afresh and is **refused, writing nothing**, while any running worker's print group mirror is not in the shadow (it would put back what the open conversion blanks), while any run is `matched_differs`, `ambiguous` or `blocked`, or while the last revert apply that ran has restore errors (run the revert again until it finishes). It also runs the Zoho org check first (`ZOHO_CRM_EXPECTED_ORG_TYPE` is required). Then, main runs before companions: each run's writes as in the table, by record id or by unique key, so a rerun updates instead of duplicating. **Every write is journalled first** (write ahead): one row per field in `zoho_catalogue_migration_journal`, with the value Zoho held before it, committed before the write is sent, then marked `written` or `failed` with Zoho's answer. A crash between the two leaves the row `planned`, and the revert reads Zoho to tell whether the write landed. Each run's report line is recorded as soon as it is written. Before each run's writes the apply checks the running worker again; if it has left the shadow, the apply stops there (`failed`, "Stopped part-way"). A write Zoho refuses is recorded with its error, the apply goes on with the other runs and ends `failed` (exit code 1); run it again and it writes what is left. When every write succeeded it closes the group mirror's pending, retrying and dead-lettered `zoho_fulfilment` deliveries of group events as skipped `superseded_by_zoho_master` (4.4; LAX Admin's "Mirrored to Zoho" reads that reason as nothing to send). **A second apply writes nothing**, and a dry run after it shows every run `matched` (the verify of step 6).

### `zoho:catalogue-master-revert` (before the flip)

`pnpm --filter @auction/worker zoho:catalogue-master-revert [--dry-run | --apply] [--csv <path>]`. The rollback "between step 5 and step 9" of 4.3. It reads the write-ahead journal of the current cycle (every apply that wrote since the last revert apply that put everything back before it: a second migrate and revert cycle restores its own values, never the first cycle's) and:

1. Puts back, explicitly, each field the open conversion blanked (`Total_Edition_Quantity`, `Collector_Allocation`, `Artist_Allocation`, `LAX_Allocation`; the ledger's `Total_Edition`) to the value Zoho held before the cycle's first apply that wrote it. It counts every journalled write, including one whose run later failed (a refused ledger, a register error) or whose process died before its report line was written. Fields the apply filled from blank are LAX's own values and stay. A field Zoho staff changed since the apply (after the unfreeze) is listed as `zoho_edited_since_apply` by the dry run before the apply overwrites it. A field whose write Zoho refused, and which Zoho has changed since, is `never_written`: Zoho's own edit, left as it is.
2. Replays the print group mirror, live, for every main run (the `group` trigger), so Zoho holds LAX's plan and counts as before the design.
3. Checks each field put back against its pre-apply value (`checkMismatches`; a mismatch after the re-mirror means LAX's own count moved since the apply).

The dry run (default) lists all three and writes nothing (the re-mirror is previewed field by field). `--apply` holds the cut-over lock like the apply, and is **refused** unless every running worker reports the group mirror live again (`ZOHO_FULFILMENT_MIRROR_MODE=live`, `ZOHO_PRINT_GROUP_MIRROR_MODE=follow`) and `ZOHO_PRINT_CATALOGUE_MODE` not `live`, so nothing undoes the revert behind it; it runs the org check too. Run again, it finds every field `already_restored` and every group in sync, and writes nothing.

**A revert apply that ends `failed` (exit code 1): run it again until it finishes.** Its summary records `restoreErrors`, the put-back writes Zoho refused. With `restoreErrors` 0 every value was put back and only a re-mirror failed: the cycle is closed, and the next apply starts a new one. With `restoreErrors` above 0 (or a revert whose process died), the cycle stays open, and **a new `zoho:catalogue-master-migrate --apply` is refused**, writing nothing, until a revert apply finishes its put-back with no error; otherwise the next revert would put back the first cycle's values over the second's. A revert refused by its guard or the lock does not count either way. Running it again is safe: what it already put back reads `already_restored`. If Zoho's validation rules fire on API writes (to be recorded in the sandbox, below), the Zoho admin disables the open-run rule before `--apply`. Records the apply created (companion runs, new main runs and their ledgers) stay; the old mirror leaves companions alone. The revert after the flip, which first copies Zoho's edits into LAX, ships with 3b.

**Report and grants** (migration 0412). `zoho_catalogue_migration_run` (one row per script run: step `migrate_dry_run`, `migrate_apply`, `revert_dry_run` or `revert_apply`, status, summary), `zoho_catalogue_migration_outcome` (one line per subject: `run:<listing id>` with its class, planned and applied writes and Zoho's values before them; `zoho:`, `ledger:`, `sku-*:`, `restore:`, `remirror:` lines), `zoho_catalogue_migration_journal` (the apply's write-ahead journal, one row per field written, which the revert reads) and `zoho_catalogue_cutover_worker` (each running worker's reported modes). `worker_app` has INSERT, SELECT and UPDATE on all four and never deletes (the cut-over is kept as its own record); `shop_app` and the Bid API have no access. The worker also reads, by column only, each listing's proofs kept (`proofs_kept_*`) and its framing offers (`shop_framing_edition_offer` option and listing, `shop_framing_option` id, frame and status; never a price or name): `WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS`. The rollback drops the four tables; export the report (`--csv`) and the journal first if an apply has run, since the revert reads its before values from the journal.

### Sandbox steps (`laxintegrationtest`), then production with the owner's go

The full cut-over of 4.3. Steps 1 to 6 and the rollback before the flip use this part; steps 7 to 10 and the revert after the flip are in [the flip](#catalogue-master-the-flip-live-sync-holds-freeze) (3b); the order mirror's part of the shadow period needs 3c.

1. **Fields.** Zoho admin creates the new fields, layout and validation rules of design section 6. **Record whether validation rules fire on API writes** by the integration user (update one run through the API with a value a rule refuses); the answer decides whether the revert first disables the open-run rule.
2. **Dry run.** `zoho:catalogue-master-migrate --dry-run --csv migrate-dry-run.csv`. Review with the owner. Settle `matched_differs` and `ambiguous` in Zoho and `blocked` in LAX, and rerun until `settled` is true.
3. **Freeze.** Zoho admin makes the `Print_Products` catalogue fields read-only for staff profiles. Set `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` (with `ZOHO_FULFILMENT_MIRROR_MODE=live`) on the worker and restart: the group mirror is now in shadow (check the `print group planned, nothing written` log with `wouldWrite`, and group deliveries skipped `shadow_zoho_master`). Wait until every running instance has reported `shadow` (about a minute; an old instance drops out 5 minutes after it stopped): setting the variable in the shell that runs the script does nothing. Sales continue; the order mirror stays live. Set `PRINT_CATALOGUE_MASTER=zoho` on shop-api and restart it: Shop Admin refuses edits to the Zoho-owned print fields (`409 managed_in_zoho`, 3b).
4. **Final dry run** under the freeze: the same classes as step 2.
5. **Apply.** `zoho:catalogue-master-migrate --apply --csv migrate-apply.csv` (refused unless every running worker reports the shadow, the report is settled, no other apply or revert is running and the last revert apply, if any, put everything back). Exit code 0 and `applied.errors` 0; otherwise read the failed lines and run it again.
6. **Verify.** `zoho:catalogue-master-migrate --dry-run`: `verified` must be true (every run `matched`, `matchedWithLaxRefresh` 0; a sale since the apply moves the limits, so apply again then verify). Anything else stops the cut-over: roll back (below) or settle and apply again.
7. **Unfreeze in Zoho** (the final field permissions) and create the `LAX print notice` workflow rule (3b), after `zoho:catalogue-cutover-preflight` confirms the flag order on both apps.
8. **Inbound sync in `dry_run`**: a full nightly pass reports zero changes (3b).
9. **Canary.** `ZOHO_PRINT_CATALOGUE_MODE=live` with `ZOHO_PRINT_CATALOGUE_ALLOWLIST` set to about ten run ids (numbered, open, a companion, one with sales) for a week; edits to runs off the list wait, are reported as `dry_run` in Last check (nothing is written to Zoho for them, so their `LAX_Sync_State` does not change) and are not overwritten (the group mirror is in shadow) (3b).
10. **Live for all**: clear the allow-list (3b). The first check after it is a full pass, which applies the edits that waited.
11. **Shadow period**: the group mirror stays in `dry_run` for two to four weeks, then is retired.

**Rollback.** Before step 5: lift the freeze and set `ZOHO_PRINT_GROUP_MIRROR_MODE=follow`; nothing was written. Between step 5 and step 9: set `ZOHO_PRINT_CATALOGUE_MODE=off` and `ZOHO_PRINT_GROUP_MIRROR_MODE=follow` (with `ZOHO_FULFILMENT_MIRROR_MODE=live`), restart the worker and wait until every running instance reports `live`, run `zoho:catalogue-master-revert --dry-run`, review what it would put back and overwrite, then `--apply`; check `checkMismatches`. If the revert apply ends `failed`, read its failed lines and run `--apply` again until it finishes (`restoreErrors` 0 and exit code 0); a new apply is refused while the last revert's put-back has errors. After step 9: the revert after the flip (3b).

## Catalogue master: the flip (live sync, holds, freeze)

Design: [Zoho CRM as catalogue master](../design/zoho-catalogue-master.md), PR 3b of section 8 (sections 2.1, 2.2, 3.1 to 3.3, 4.3 steps 7 to 10 and the revert after the flip, 10.2). **Nothing changes on deploy**: `ZOHO_PRINT_CATALOGUE_MODE` stays `off`, `PRINT_CATALOGUE_MASTER` stays `lax`, nothing new is scheduled, and the registries and holds start empty.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_PRINT_CATALOGUE_MODE=live` | worker | The live inbound sync. Requires, besides the dry run's settings, `SHOP_API_INVENTORY_BASE_URL`, `INVENTORY_MACHINE_CLIENT_ID` and `INVENTORY_MACHINE_CLIENT_SECRET` (LAX Shop is changed over the inventory machine route) and `ZOHO_ARTWORK_WRITEBACK_MODE=live` (the stock codes LAX issues reach Zoho through the artwork write-back), and `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` (in `follow` the group mirror writes the Zoho-owned plan fields from LAX, so the two would both own them). The worker refuses to start otherwise. |
| `ZOHO_PRINT_CATALOGUE_ALLOWLIST` | worker | The canary (above). |
| `PRINT_CATALOGUE_MASTER` | shop-api | `lax` (default) \| `zoho`, the freeze of 4.3 step 3. `zoho`: Shop Admin refuses edits to the Zoho-owned print fields (`LAX_RECORD_FIELDS.shop_artwork_prints`: title and price of a prints listing, its run, proofs, a new main or companion run) with `409` `shop.managed_in_zoho`, including the paths that create one: `POST /admin/v1/artworks` with a run or with prints, `POST /admin/v1/artworks/import` of a run of prints, and `POST /admin/v1/artworks/:id/proof-listings`. While `lax`, the internal route refuses the worker's live apply (`409` `print_catalogue_master_is_lax`; the worker reports `apply_failed` with `detail.refusal` `print_catalogue_master_is_lax` and retries the record on the next pass, see "Flags out of order" below); dry runs and the revert's copy-back (`reverted_from_zoho_master`) are always taken. Set back to `lax` by the revert. |

**One path per record, under its lock.** A notice, the 15-minute check, the nightly pass and a LAX-side re-check all decide a record with the dry run's pure assessment (`assessPrintRun`, `assessOriginal`) and, when the record is live (live mode, and the allow-list empty or naming it), carry the decision out (`CatalogueLiveApply`) holding a Postgres advisory lock for that record (`zoho_catalogue_record:<module>:<id>`, tried, never waited for). A record another process holds is reported `skipped` / `record_busy` and read again by the next pass. Every write compares first, so **a full live pass over records already in step writes nothing** (`detail.live.writes` is 0).

- **Print run applied** (`create`, `update`, `unchanged`): the main run's register `LAX-PRT` row is issued (`issuePrintGroup`, keyed to the `Print_Products` id); LAX Shop's listing is made or changed over `POST /internal/inventory/zoho-print-catalogue` (below); the run's `Edition_Ledgers` record (`group:<Print_Group_ID>` for a main run, `run:<LAX_Run_Ref>` for a companion) is kept by the migration's own plan (`migrationLedgerPlan`: numbered size as applied, actuals, `Held_For_Collector`); then the LAX-owned fields are written back where Zoho differs (`liveRunWriteBack`): `Print_Group_ID` and `LAX_Run_Ref` once (never over a value Zoho holds), `LAX_First_Sale`, `LAX_Highest_Number_Allocated`, `LAX_Allocated_*` (numbered), `LAX_Price_Floor`, `LAX_Sync_State` = `Applied`, `LAX_Sync_Issue` blank. The order mirror keeps them current between passes ([Catalogue master: the order mirror](#catalogue-master-the-order-mirror)).
- **Held**: nothing is applied. Every hold is stored (below), and Zoho shows `LAX_Sync_State` = `Held` with every open reason in `LAX_Sync_Issue`. A LAX Shop refusal (its own run rules: a numbered plan once prints are offered, an invalid run) is a hold too (`lax_shop_refused`), never an overwrite. A blank `Base_Price` on prints LAX already offers at a price, or has sold, is held (`base_price_missing`), so it never clears the price on sale.
- **Original created** (a new Product with a blank `Reference_Stock_Code`, a registered artist and `Collection_Code`): LAX issues the code with `issue()` (serialised per series; its first production caller). The register write publishes `artwork_register.stock_code_assigned` in the same transaction, and the `zoho_artwork_writeback` consumer writes it to Zoho and retries it until it lands (dead-lettered after its retries, as every delivery). Until the code is in Zoho, `LAX_Sync_State` reads `Waiting for LAX`; the next pass that finds it there writes `Applied`. Runs waiting for this original are re-checked. Live, the artwork sync no longer creates new originals from a code typed in Zoho (`intake_by_catalogue_master`); for a Product off the canary's list it still does, as before.
- **A pass that fails part-way** (Zoho refuses a write, the process dies): the record is reported `apply_failed`, its version is not marked assessed, and the watermark is not moved past it, so the next check reads it again. Each step is keyed or by id, so the next pass finishes it without a second register row, listing or ledger.
- **A Zoho edit during a pass** is never overwritten: the write-back touches LAX-owned fields only, and the edit's newer `Modified_Time` is read by the next check. **An older version is never applied over a newer one**: under the record's lock the pass compares the version it read with the one the live ledger already has as applied, and when a notice applied a newer one meanwhile the record is reported `stale` (`newer_version_applied`) and left as it is.
- **Off the allow-list** (the canary week): the record is reported `dry_run` ("would apply") in Last check, nothing is written to LAX or to Zoho (its `LAX_Sync_State` stays as it was), and its version is not marked assessed in the live ledger, so it is applied once it is on the list or the list is cleared.
- **A changed allow-list starts a full pass.** Every full live pass records the allow-list it ran under (`detail.allowlist` on the run). When the list in force differs from the one the last finished full live pass ran under (it was changed or cleared, or live was just switched on), the next 15-minute check runs as a full pass (`full:live:<time>`) instead of an incremental one, so edits made off the list are applied within 15 minutes, not at night. The checks after it are incremental again.
- **A full pass for the allow-list that fails or stops backs off.** When that full pass fails (a Zoho error), stops at the credit floor or for a missing scope, the next 15-minute checks are incremental again, and the full pass is tried once more an hour after the failed one, then after 2, 4 and at most 8 hours for each further one in a row under the same list (`FULL_PASS_RETRY_BASE_MS`, `FULL_PASS_RETRY_MAX_MS`). The nightly pass is a full pass as always, so the edits off the list are applied at night at the latest. While the full pass waits, each check records `detail.fullPassPending` (`failures`, `lastStatus`, `retryAt`) and Last check shows "Full check waiting after a failed one" on the 15-minute check. The metric `auction_worker_zoho_catalogue_full_pass_failures` counts the full passes failed in a row (it stays at the count until a full pass finishes, also across the 15-minute checks under an unchanged list, and reads 0 once one finishes), and from the second the sync alerts `zoho_catalogue_full_pass_failing` with the next attempt (`nextFullPassAt`). Look at why it fails (`detail.error` on the `full:live:*` run, the credit floor alert, Sync health's scopes) rather than restarting the worker: a restart does not reset the backoff.
- **Flags out of order** (the worker's sync `live` while shop-api is still on `PRINT_CATALOGUE_MASTER=lax`): safe, nothing is written; shop-api refuses every live apply, each record is reported `apply_failed` with `detail.refusal` `print_catalogue_master_is_lax`, and the watermark stays before the oldest of them for an hour after its Zoho edit (`FLAGS_OUT_OF_ORDER_HOLD_MS`), so a quick fix applies them on the next check. After that hour the watermark moves on, so misordered flags left over a weekend never make every check re-read a growing window of Zoho (and run into the credit floor). The records are not lost: they are never marked assessed, and a full pass that met refusals counts as failed for the backoff above (`lastStatus` `flags_out_of_order`), so the full pass is retried after 1, 2, 4 and at most 8 hours, and at night, until one applies them. It does not clear by itself: the pass records `detail.flagsOutOfOrder` (the records refused), Last check shows "Flags out of order: nothing was applied" on the pass, the metric `auction_worker_zoho_catalogue_flags_out_of_order` holds the count, and the sync alerts `zoho_catalogue_flags_out_of_order` once per pass or notice (instead of one `zoho_catalogue_apply_failed` per record). Treat it as "finish step 3": set `PRINT_CATALOGUE_MASTER=zoho` on shop-api and restart it (the next check applies the records edited in the last hour; the next full pass, at the latest at night, applies the older ones), or put `ZOHO_PRINT_CATALOGUE_MODE` back to `dry_run`. `zoho:catalogue-cutover-preflight` (below) catches it before the steps that depend on the order.

**LAX Shop's side.** `POST /internal/inventory/zoho-print-catalogue` (inventory machine credential) applies the run's Zoho-owned fields in one shop transaction, through the same services Shop Admin uses: a new main run's draft is made from the original's lax.art listing (`printsFromOriginal`), a companion from its main run's listing; an existing listing's run changes through `changeRun` (the core of "Replace run": an open run's new ratio starts a new period; any other change plans the prints again, refused once prints are offered). The frames Zoho offers are kept in `shop_artwork.frames_offered` (migration 0413). Every change is in the listing's history (`shop_admin_audit`, actor `system:zoho-catalogue-master`, the Zoho record and the reason `zoho_master` or `reverted_from_zoho_master`). A refusal answers `refused` with its code and rolls everything back. `dryRun: true` answers and rolls back. `clearPrints` no longer asks for DELETE on the append-only stock batches when a run has none (shop_app holds no DELETE there).

**Holds** (`zoho_catalogue_hold`, migration 0413): one open row per record, field, reason and Zoho value (`hold_key`), with what it waits for (`zoho_edit`, `basket_closed`, `original_in_register`, `reservation_done`) and, for a run waiting for its original, the original's Product id (`scope_ref`). Each apply reconciles the record's open holds: new ones opened, ones still found marked checked, ones no longer found closed (`recheck_zoho`, `recheck_lax` or `record_gone`). Closed rows are the record's history. A run deleted in Zoho with sales is held (`run_deleted_with_sales`).

**LAX-side re-check hook (3.3).** A LAX change that can clear a hold queues `zoho-catalogue-recheck` on the catalogue queue (one job per kind of change and scope at a time, by BullMQ's deduplication; finished and failed jobs are not kept, so a failed re-check never blocks the next request): a new original in the register (the live sync's issue, and the artwork sync's create) re-checks the runs waiting for it; a paid order or a released edition (heard by the fulfilment mirror) re-checks holds waiting for a basket or a reservation. The job reads the records from Zoho and applies them again without a Zoho edit. **Safety net:** every live pass ends by re-checking every hold that waits for LAX state (basket expiry has no event). LAX does not yet compute frames in use by baskets and reservations (`framesInUse` is empty), so no hold waits for them today; the hook and the safety net are in place for it.

**Accept Zoho's: legacy codes only (10.2).** `issue()` and `issuePrintGroup()` mark the register's `created` entry `issuedByLax`. For such a record the stock-code conflict offers only "Keep LAX's" (`canAcceptZoho` false), and accepting Zoho's is refused (`409`, `code_issued_by_lax`). A code that came from Zoho before the switch keeps both choices, as today. The stock-code write-back reads, compares and writes `Reference_Stock_Code` under the Product's `zoho_listing:{registerId}` advisory lock (the one every Products writer takes, and the live sync's `LAX_Sync_*` write on an original), and reads Zoho once more just before the write: a code typed in between is left alone and the delivery retried, which raises it as a conflict.

**Code registries (10.2).** `artwork_code_registry_artist`, `_collection` and `_maker` (migration 0413), append-only. `pnpm --filter @auction/worker zoho:code-registry-backfill [--dry-run | --apply] [--csv <path>]` fills the artist and collection registries from every stock code in the register (`planRegistryBackfill`), and reports, never adds, the codes it leaves out: unreadable codes, artist or collection parts outside the owners' patterns (legacy codes), an artist under two codes, a code on two artists, an artist not in Zoho. Idempotent. Once anything is stored, the catalogue sync checks against the stored registry together with what the backfill would add from the register now (its own plan, so nothing that clashes with a stored entry is added): a code that reaches the register after the backfill (an off-list original taken in during the canary) is known at once. Before, it derives the same registry from the register. New artists and collections are added in LAX Admin (PR 4); until then a new collection is held (`unknown_code`).

**Grants** (migration 0413): `worker_app` INSERT, SELECT, UPDATE on `zoho_catalogue_hold` (never DELETE); INSERT, SELECT on the three registries (never UPDATE or DELETE); column SELECT on `shop_artwork.frames_offered`. `shop_app` reads the holds and registries; `api_app` is denied. The catalogue sync's tables accept `live` as a mode, and the cut-over's tables the `copy_back_*` steps. Rollback: `0413_rollback.sql` (deletes the live reports so the dry-run-only checks come back; run the revert after the flip first).

**Cut-over preflight: the flag order on both apps.** `pnpm --filter @auction/worker zoho:catalogue-cutover-preflight [--before-step 7|9|10]` (step 7 by default) reads what every running worker reported in the last 5 minutes (`zoho_catalogue_cutover_worker`) and asks the running shop-api which side masters the print catalogue (`GET /internal/inventory/zoho-print-catalogue/master`, the inventory machine credential: `SHOP_API_INVENTORY_BASE_URL`, `INVENTORY_MACHINE_CLIENT_ID`, `INVENTORY_MACHINE_CLIENT_SECRET`). Never this shell's environment. It writes nothing in LAX or Zoho and never calls Zoho. Run it after shop-api's rollout has finished: the route answers from whichever shop-api instance takes the request, so during a rolling deploy one instance may still be on the old flag (the workers are covered per instance, since each one reports its own modes). It prints the workers' modes, shop-api's flag and each problem, and exits 1 when there is one:

| Before step | Needs |
|-------------|-------|
| 7 | shop-api on `PRINT_CATALOGUE_MASTER=zoho`, every worker's group mirror in the shadow (step 3), the inbound sync not `live` yet |
| 9 | as for 7, and the inbound sync in `dry_run` on every worker (step 8) |
| 10 | as for 7, and the inbound sync `live` on every worker (step 9) |

Whatever the step, the sync `live` while shop-api is on `lax` is reported first as `flags_out_of_order`. No worker reporting, or shop-api not answering (unreachable, wrong credential, or a shop-api older than this route), is a problem too: nothing proves the order.

**Cut-over steps 7 to 10** (after step 6 of the cut-over above):

7. Run `zoho:catalogue-cutover-preflight` (exit code 0) first. Zoho admin applies the final field permissions and creates the `LAX print notice` rule. `PRINT_CATALOGUE_MASTER=zoho` stays set on shop-api from step 3: from now on print fields change in Zoho only.
8. `ZOHO_PRINT_CATALOGUE_MODE=dry_run`: a full nightly pass reports no `update` and no `create` for linked runs. Run `zoho:code-registry-backfill --dry-run`, review the problems, then `--apply`.
9. Run `zoho:catalogue-cutover-preflight --before-step 9` (exit code 0) first. Canary: `ZOHO_PRINT_CATALOGUE_MODE=live`, `ZOHO_ARTWORK_WRITEBACK_MODE=live` (and `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`, still set from step 3), `ZOHO_PRINT_CATALOGUE_ALLOWLIST` about ten runs (numbered, open, a companion, one with sales) and a test Product. The worker refuses to start live with the group mirror in `follow`, and shop-api refuses the live apply unless `PRINT_CATALOGUE_MASTER=zoho`. The first check is a full pass (if it fails or stops, see the backoff above). Watch holds (`select * from zoho_catalogue_hold where closed_at is null`), `detail.live` on the outcomes, `Waiting for LAX` on the test Product until its stock code lands, and the `dry_run` outcomes of the runs off the list in Last check (nothing is written to Zoho for them). Measure the credits a full live pass uses against the credit floor.
10. Run `zoho:catalogue-cutover-preflight --before-step 10` (exit code 0) first. Clear the allow-list and restart the worker. The next 15-minute check is a full pass and applies the edits waiting since step 7 (if it fails or stops, the checks fall back to incremental and it is retried with the backoff above, or at night). Before this step, the open gaps must have landed: a run deleted in Zoho with sales withdrawn from sale (design 3.1), and frames in use computed (`framesInUse`). Then switch the order mirror's catalogue step live ([below](#catalogue-master-the-order-mirror)).

**Revert after the flip** (4.3, "after step 9"), in this order:

1. `ZOHO_PRINT_CATALOGUE_MODE=off` and `ZOHO_ORDER_MIRROR_CATALOGUE_MODE=off` on the worker (keep `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`), restart. The worker refuses to start with the order mirror's catalogue step live and the sync off.
2. `zoho:catalogue-master-revert --copy-back --dry-run`, review (LAX Shop answers what would change and rolls back), then `--copy-back --apply`. It copies the Zoho-owned print fields of every linked run into LAX Shop's listing where they differ (reason `reverted_from_zoho_master`), so **edits made in Zoho after the flip are kept**. A run with an open hold is not copied (LAX never took that value), nor one the live sync's assessment (`assessPrintRun`) would hold now, though it was never assessed live (off the canary's list, or edited after step 1), for example a `Base_Price` below the floor (`held_not_copied`), nor one LAX Shop's rules refuse; all are listed. Refused unless every running worker reports the inbound sync not live and the group mirror still shadowed. Idempotent (`in_step`).
3. `PRINT_CATALOGUE_MASTER=lax` on shop-api; `ZOHO_PRINT_GROUP_MIRROR_MODE=follow` on the worker; restart.
4. `zoho:catalogue-master-revert --dry-run`, then `--apply` (the rollback above). Refused while the inbound sync has run live since the last finished copy-back. Edits made in Zoho after this point are overwritten by the mirror, as before the design; the Zoho admin restores the pre-design field permissions.

## Catalogue master: the order mirror

Design: [Zoho CRM as catalogue master](../design/zoho-catalogue-master.md), PR 3c of section 8 (sections 1.3 to 1.5 and 4.4). **Nothing changes on deploy**: `ZOHO_ORDER_MIRROR_CATALOGUE_MODE` defaults to `off`, which builds nothing, and the order mirror then reads and writes exactly what [Print orders to Zoho](#print-orders-to-zoho-outbound) describes. No migration: the step reads through the column grants the live sync already holds and takes the live sync's own record lock.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_ORDER_MIRROR_CATALOGUE_MODE` | worker | `off` (default) \| `dry_run` \| `live`. Needs `ZOHO_FULFILMENT_MIRROR_MODE` not `off`. `live` also needs `ZOHO_FULFILMENT_MIRROR_MODE=live`, `ZOHO_PRINT_CATALOGUE_MODE=live` with an **empty** `ZOHO_PRINT_CATALOGUE_ALLOWLIST` (off the canary's list a run's Zoho offer may hold edits LAX has not applied), `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` (in `follow` it writes the same ledger another way) and `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS=on`. The worker refuses to start otherwise. A dry-run order mirror never writes, whatever this says. |

**What it keeps, per run sold on the order** (a main run, or a companion run with its own `Print_Products` record found by `LAX_Run_Ref`). Proofs and set-apart listings are not runs and keep today's path.

| Zoho record | Fields | Computed by |
|-------------|--------|-------------|
| `Print_Products` (the run's own) | `LAX_First_Sale` (London date of the first paid, unreleased sale; cleared when refunds leave none), and for a numbered run `LAX_Highest_Number_Allocated` and `LAX_Allocated_COL` / `_ART` / `_LAX` (an open run's are never written, rule 6); `Print_Sold` (checkbox) | `runSaleWrite` in `@auction/artwork-register-contracts`: the same field pairs the migration and the live sync's write-back use (`RUN_SALE_FIELDS`), so the two LAX writers can never disagree |
| `Edition_Ledgers` (`group:{Print_Group_ID}` or `run:{LAX_Run_Ref}`) | `Assigned_To_Client` / `_Artist` / `_LAX`, `Print_Sold`, `Total_Edition` (numbered size as applied), `Held_For_Collector` (open runs: held for the collector and not sold) | `liveLedgerWrite`, the migration's own ledger plan |
| `Print_SKUs` | `Linked_Print_Product_Group` is the run's own record (a companion's, not its main run's, design 1.5) | as before |

**Sold, not reserved (open question for the owner).** `LAX_Highest_Number_Allocated` and `LAX_Allocated_*` count prints on paid, unreleased orders, while design 1.3 says "reserved or sold". The migration, the 3b write-back and this step all count the same way (`runSalePairs`), so the writers never disagree. Counting reservations too would need the mirror to hear every basket reservation and expiry, which it does not, so those fields could not stay in step; until the owner decides, a print in an open basket is protected by the catalogue sync's hold (3.3), not by Zoho's validation rules.

The LAX side is read by the migration's own reader (`lax.run`, sales and actuals from the same queries the cut-over counted), so the open-edition apportionment (10 / 10 / 4 by default, cumulative across batches) and the hold for the collector (`shop_edition.held_for_buyer`, transferred when the original sells by `collector-transfer.ts`) are LAX Shop's and are only mirrored here, never recomputed.

**SKUs checked against the offer (1.5).** Only the first time a SKU is written (its `Print_SKUs` record does not exist yet), its parts are checked against the run's offer: Zoho's (`Print_Size`, `Print_Paper`, `Frames_Offered` on the run's record; `runOfferOf`, `skuOfferRefusal`) or the one LAX applied (the listing's size, paper and frames). A change the catalogue sync holds (3.1) leaves LAX's applied value in force, so it never refuses what LAX still sells. A SKU already in Zoho is never checked again: a frame removed after a sale leaves that sale, its SKU and its print in the dispatch record's parcel untouched (3.1: existing reservations complete). A part outside both offers, or a run whose size or paper neither side defines, fails that line for staff exactly as an unmappable part does (`print_order_not_mirrored`, with the line and `frame_not_offered`, `size_not_offered`, `paper_not_offered` or "the run's offer is not in Zoho"); the order's other lines, framing, dispatch and the run's facts are still written, and the print is still in its parcel. The holder part (`COL`, `ART`, `LAX`) is never refused. Checkout and gallery sales are not yet limited to `Frames_Offered`; until they are, a frame removed in Zoho can still be sold and its order fails here for staff.

**Listing events too.** A batch of open prints, or the original's sale moving held prints to the collector, changes `Held_For_Collector` with no order: both raise `shop.editions.allocated` on the run, and that event's `group` delivery now also runs the step for that run after the (shadowed) group mirror. `shop.artwork.updated` (a title, price or image edit) changes none of these facts and never runs the step, so it costs no reads. Its result is the group mirror's unless that skipped and the step wrote, when it is `success` (`Run:{listing id}`).

**Swaps stay in their run.** A print swap (`shop.print.swapped`) only ever sends another print of the same run: shop-api picks the replacement from the line's own listing, and its swap store refuses at the database a print of any other run ("A print can only be swapped for another print of its run"). The order line keeps its listing, so the swap's delivery recomputes that one run, and no other run's facts can go stale.

**Always in sync.** Every write compares with Zoho first, so a delivery over a run already in step writes nothing and a full pass over every order changes nothing; facts are read as LAX holds them when the step runs, so a repeated, late or out-of-order event (paid, released, refunded, cancelled) writes nothing stale. Live, the read, compare and write happen under the catalogue sync's own advisory lock on the run's record (`zoho_catalogue_record:Print_Products:<id>`), tried and never waited for: the sync's write-back and this step never interleave. A record the sync holds is retried (`catalogue_record_busy`, 503), as is a run or ledger the sync has not made yet (`print_run_not_in_zoho`, `edition_ledger_not_in_zoho`). Such a run never holds up the rest of the order: its other runs, SKUs, framing and dispatch (with every print in the parcel) are written first, the waiting run's SKU is left until its record exists, and only then is the delivery retried; both go through the delivery's backoff and dead-letter as "Zoho fulfilment" if they persist. A write Zoho refuses part-way is finished by the next delivery without writing anything twice.

**In `dry_run`** it reads each run and logs, field by field, what it would write (`order mirror catalogue step would update, nothing written`, with Zoho's values in `before`) and each SKU it would refuse (`order mirror catalogue step (dry run): this SKU would fail the order for staff`). A failed read is logged and never changes how the order is delivered: the order is mirrored exactly as with the step off, the main-run ledger included.

**Cut-over.** `dry_run` from the canary (step 9) once the Zoho admin has made every field of section 6; read the log for a few orders, a refund and an open run. `live` with step 10, after the allow-list is cleared. On a revert, set it to `off` first (above).

## Switching a write-back to live without losing changes

A Zoho write-back in `dry_run` handles each event, logs what it would send and marks the delivery **skipped** (`dry_run`). A skipped delivery is never picked up again, so switching to `live` does not on its own send what changed during the dry run. This covers the artwork writeback (Status and stock code, `zoho_artwork_writeback`), the LAX listing (`zoho_artwork_listing`) and the fulfilment mirror (print groups and orders, `zoho_fulfilment`). The nightly listing and Status passes repair the listing and the Status (the Status whenever `ZOHO_ARTWORK_WRITEBACK_MODE` is not `off`, through the listing job or its own `zoho-status-nightly-check`). Nothing repairs the stock code, print groups or orders. LAX Admin's "Mirrored to Zoho" badge also keeps showing `dry_run` until those deliveries are handled live.

The catch-up puts back to pending exactly the deliveries one write-back skipped as `dry_run`. The live worker then sends them through its usual drain: one at a time, through the shared Zoho rate limit, circuit breaker, retries and dead-letter ledger. Each write-back reads LAX and Zoho when it handles an event and writes only what differs. An old event therefore sends the state that is true now, once, and running the catch-up again changes nothing.

```bash
pnpm --filter @auction/worker zoho:catch-up-after-live --consumer <zoho_artwork_writeback|zoho_artwork_listing|zoho_fulfilment> [--dry-run] [--limit N]
```

On test, run it with the **Zoho CRM maintenance (test)** workflow: action `catch-up-preview` or `catch-up`, plus the `consumer`. The workflow reads the modes from the GitHub `test` environment variables (`ZOHO_ARTWORK_WRITEBACK_MODE`, `ZOHO_ARTWORK_LISTING_MODE`, `ZOHO_FULFILMENT_MIRROR_MODE`), so set the chosen one to `live` there first.

Steps, one write-back at a time:

1. While still in `dry_run`, preview: `--dry-run` (workflow `catch-up-preview`). It prints `{"consumer", "mode", "apply": false, "dryRunSkipped", "requeued": 0, "remaining"}` and changes nothing. `dryRunSkipped` is how many deliveries will be sent.
2. Switch that write-back's mode variable to `live`. This turns on the wrong-org guard, so `ZOHO_CRM_EXPECTED_ORG_TYPE` must match. Deploy and wait for the worker to restart in `live`. It refuses to start if the org does not match.
3. Run the catch-up without `--dry-run` (workflow `catch-up`). It refuses unless the variable it reads says `live`. In `dry_run` the worker would skip the deliveries again. In `off` it would mark them `writeback_off`, which loses the `dry_run` mark the catch-up looks for. For a large backlog, use `--limit` (for example 500) and run it again until `remaining` is 0. The put-back deliveries queue ahead of newer events for that write-back.
4. Watch the queue drain: Sync health (writes waiting, dead-lettered) and Failed jobs. Spot-check a few records in Zoho. Run the preview again: `dryRunSkipped` should be 0.

Run the catch-up only after the worker is really `live`. If the worker is still in `dry_run`, it re-skips the deliveries as `dry_run`, and running again once it is live picks them up. Only deliveries skipped as `dry_run` are touched: other skips (already in sync, not paid, a raised Status conflict) and other consumers stay as they are. No mode is changed by the task.

## Mirror status per record (LAX Admin read)

LAX Admin can ask whether an order or an artwork reached Zoho (design: `docs/design/staff-gaps-delivery-zoho-alerts.md`, GAP-18). Nothing is stored for it: the state is worked out from `domain_event_delivery` on every read.

`GET /admin/v1/zoho-mirror/status?entity=order|artwork&id=…` (one record) and `GET /admin/v1/zoho-mirror/statuses?entity=…&ids=a,b,c` (up to 100, for a list column; the route counts the ids). `order` reads the `zoho_fulfilment` deliveries of the order-mirror events (`FULFILMENT_TRIGGER_KINDS`) whose payload `orderId` is the order, and needs `order.read`; `artwork` reads the `zoho_artwork_writeback` deliveries of the register entry's `artwork_register.offer_changed` and `artwork_register.stock_code_assigned` events, and the `zoho_artwork_listing` deliveries described below, and needs `artwork_register.read`.

**An artwork's state reads two of the consumers that write its Zoho Product:** the Status writeback (`zoho_artwork_writeback`: the Status and the stock code) and the LAX listing (`zoho_artwork_listing`: the listing fields). The stock location (`zoho_artwork_location`: `LAX_Location`) is not read; a failed location write shows in Failed jobs as "Zoho artworks (stock location)". The listing's deliveries read are those LAX Admin can tie to the artwork from the register alone, the same two links the worker follows: the listing's delivery of the register entry's `artwork_register.offer_changed`, and its deliveries of `shop.artwork.created` / `shop.artwork.updated` for the lax.art listing the artwork is offered through (`offer_ref_kind = shop_artwork`) or was drafted into (`lax_art_draft_created`) (`ARTWORK_LISTING_EVENT`). The listing's lot and sale events are fanned out to artworks through LAX Bid's lot table, which LAX Shop is not granted, so a failure on one of those still shows only in Failed jobs and the nightly Last check. The two consumers' deliveries are read as one list, oldest event first (on one event, the writeback's before the listing's), so the newest outcome of either decides and a listing that dead-lettered, is retrying or ran as a dry run shows as such. The listing is its own part of the record: a failed listing is put right only by a later good listing delivery, and a failed Status only by a later good Status write. The listing's "already in sync" and "Zoho shows a newer listing" skips count as mirrored, and are recorded only live: a dry run records every listing delivery that is not a failure as `dry_run`. Only a listing success proves `live`; a listing skip reads in the listing's configured mode. Its reference (a count of Products written) is never shown as the Zoho record. `mode`, when the ledger does not prove one, is the configured mode of the consumer that made the delivery: `ZOHO_ARTWORK_LISTING_MODE` for a listing delivery, `ZOHO_ARTWORK_WRITEBACK_MODE` for a Status writeback one. So with the writeback `off` and the listing `live`, a dead-lettered listing reads failed in `live`, and an unfinished listing reads pending, not "Zoho mirroring is off". The badge's states and copy are unchanged.

The consumer names, the events and the skip reasons are written once, in `packages/types/src/zoho-mirror.ts`; the worker emits them from there and the read interprets them from there, so a renamed reason cannot silently read as "nothing to mirror".

| State | Derived from |
|-------|--------------|
| `failed` | a delivery dead-lettered, or was skipped `order_prints_not_mirrored` (order) or `status_conflict_raised` / `stock_code_conflict_raised` (artwork), and no later good delivery of **the same part of the record** has put it right. It wins over anything newer. For an order, a print failure is put right only by a later good `shop.order.paid` or `shop.print.swapped` delivery (`ORDER_EVENTS_THAT_SET_PRINTS`), since the pick and dispatch steps succeed without reporting prints; any other order failure by any later good delivery. For an artwork, a failed Status is put right only by a later good Status write, a failed stock code by a later good stock code write or by staff resolving the stock code conflict (accepting Zoho's code or keeping LAX's: resolving publishes no event, so the read takes `artwork_register_conflict.resolved_at` for an artwork with no stock code conflict still open, and a `stock_code_conflict_raised` skip recorded before it no longer counts), and a failed listing by a later good listing delivery. |
| `mirrored` | otherwise, the newest delivery succeeded, or was skipped because Zoho already held the data (`order_already_in_sync`, `status_already_in_sync`, `stock_code_already_in_sync`, `listing_already_in_sync`, `newer_listing_in_zoho`) |
| `pending` | the newest delivery is `pending`, `processing` or `retryable` |
| `dry_run` | the newest delivery was skipped as `dry_run` |
| `not_applicable` | `mirroring_off` (the mirror is configured off and the record is not already mirrored, or skipped `writeback_off`; for an artwork whose `ZOHO_ARTWORK_LISTING_MODE` is `dry_run` or `live`, newer write-back deliveries that only say the write-back is off are passed over and the listing's newest delivery decides, or `not_sent_yet` in the listing's mode when there is none); `not_paid` (an order with nothing sent that is not paid, or skipped `order_not_paid`); `not_in_register` (skipped `register_entry_missing`); `not_sent_yet` (a paid order or an artwork with nothing sent; an artwork with nothing sent reads `mirroring_off` only when both `ZOHO_ARTWORK_WRITEBACK_MODE` and `ZOHO_ARTWORK_LISTING_MODE` are `off`, and otherwise in the mode of the one that is on); `nothing_to_mirror` (any other skip reason) |

`mode` is what the ledger proves (a success, or an "already in sync" skip of the order mirror or the Status writeback, is recorded only live, a dry-run skip only in a dry run, an off skip only when off); otherwise it is the mode shop-api is configured with, from `ZOHO_FULFILMENT_MIRROR_MODE` (orders), `ZOHO_ARTWORK_WRITEBACK_MODE` (an artwork's Status writeback) and `ZOHO_ARTWORK_LISTING_MODE` (an artwork's LAX listing) set on **shop-api** to the worker's values. They are optional there: unset, `mode` is `null` for a failed or pending record, and "Zoho mirroring is off" is shown only when the ledger says so. `zoho_sync_health` does not hold these modes, and the read stores nothing.

Whether an order is paid (`shop_order.paid_at`, as the order mirror decides it) is read only for orders with no delivery, in one query by primary key for the batch. The error text is the ledger's already redacted `last_error`; no buyer data is read. The badge and details copy (Z3) is in `packages/shop-contracts/src/zoho-mirror-copy.ts`.

Query plan: the order read is held to the order-mirror event types, so Postgres reaches `domain_events` through `domain_events_event_type_idx` instead of scanning every event; the artwork read uses `domain_events_aggregate_idx` and `domain_event_delivery_consumer_event_id_unique`. The plans are in PR #1516.

## Quality checks from Zoho (inbound)

This follows the approved Zoho CRM decisions of 11-04: leads are not auto-converted; fulfilment is owned in LAX Admin and mirrored to Zoho; printing and framing jobs stay in Zoho; and Zoho's **QC Passed** moves the LAX line to **ready to pack**. (ZO1-ZO24 cover offering artworks from Zoho and do not apply here.) In code and in LAX Admin the step is called "Quality check passed", the production task status `qc_passed`; that is the approved "ready to pack" (LAX has no separate ready-to-pack status).

Printing and framing jobs stay owned in Zoho. When a Zoho job reaches `QC Passed`, LAX moves the print on the order line to **Quality check passed** (the production task status LAX Admin shows before packing); the order mirror then shows it in Zoho as it already does. LAX never writes the job's QC status.

1. **Signed notice.** A Zoho workflow rule posts `{"module":"Framing_Jobs","recordId":"…","modifiedTime":"…"}` to `POST /webhooks/zoho/qc` with the shared secret in `X-LAX-Webhook-Secret` (`ZOHO_QC_WEBHOOK_SECRET`, api, 32+ characters; unset, the route answers `503` and stores nothing). The secret is a static header, not a signature: a captured request can be replayed, which only costs one Zoho read because the worker acts on the record, not the notice. A `modifiedTime` more than five minutes ahead of the API's clock is refused with `400`, and the route is rate limited per client address like the other inbound webhooks. The API stores it in `webhook_event` (source `zoho_qc`, idempotent on module, record id and modified time) and queues it, exactly as the artwork notice.
2. **The worker reads the record**, not the notice, so the state acted on is always Zoho's latest. An older notice processed late sees the newer status and cannot undo it; a record older than the notice (Zoho lag) is retried; anything other than `QC Passed` does nothing.
3. **The record names the line.** The job's order-reference field (`ZOHO_FULFILMENT_ORDER_REF_FIELD`, the same one the order mirror writes) holds `{order reference}/{line id}`: for a framing job the framing line, which resolves to the print it is sold with. The reference must match the line's order. Nothing is guessed.
4. **LAX Shop makes the change** (`POST /internal/inventory/zoho-qc-passed`, inventory machine credential), through the same production task rules as LAX Admin: a task awaiting its check (or printing, which passes through it) becomes quality check passed, with an audit row by `system:zoho-qc` that carries the Zoho module and record id; one already there or further on is left alone, so a repeat changes nothing. A print whose frame is still open in LAX Admin is not passed.

A cancelled, expired, failed-payment or refunded order's print is not moved (`not_ready`, so it reaches staff as below); a print whose task is already dispatched (`completed`) is accepted as already done and left alone.

**One way.** LAX never moves back: if Zoho later goes QC Passed → Rework Required, the LAX task stays at quality check passed. This is deliberate; staff handle rework in Zoho and, if needed, in LAX Admin.

A record Zoho no longer has, with no usable reference, matching no line or order, with no production task, a task that cannot pass yet (queued, failed, cancelled) or an open frame fails the notice: it is retried, then shows in Failed jobs as "Zoho quality checks" for staff. Replaying it after the cause is put right is safe.

**No loop.** The path only reads Zoho. The order mirror's writes carry no workflow trigger (`ZOHO_CRM_UPSERT_TRIGGER`) and never write `QC Passed`, so LAX's own mirror write cannot raise a notice that moves anything.

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_QC_READY_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `off` calls neither Zoho nor LAX Shop and does not consume notices: they stay stored and unprocessed (the worker's drain skips them); `dry_run` reads Zoho and logs what it would move; `live` moves the print. Not `off` needs the Zoho OAuth values, `SHOP_API_INVENTORY_BASE_URL`, the inventory machine pair and `WEBHOOK_EVENTS_PROCESS=true`. |
| `ZOHO_QC_WEBHOOK_SECRET` | api | Shared secret for the route above. |

**Turning it on loses no notices.** Notices received while the mode is `off` wait in `webhook_event` and are processed, oldest first, once the mode is `dry_run` or `live` and the worker restarts. `dry_run` only logs, and it marks them processed, so to move prints from notices that arrived while off, switch from `off` straight to `live`; otherwise re-send from Zoho. Each notice is read against Zoho's current record, so old ones are safe.

**Before turning it on** the owners add the order-reference field to `Framing_Jobs` (see Print orders to Zoho) and a workflow rule on `Framing_Jobs` (edited, `Status` changed) with a webhook to `/webhooks/zoho/qc`. Until then it stays `off`. Only `Framing_Jobs` is a quality check module today; a printing-job module joins by adding it to `ZOHO_QC_MODULES` once it exists in Zoho and carries the same reference.

## Sync health (LAX Admin)

LAX Admin's From Zoho › Sync health tab (read with `artwork_register.read`, which `artwork_register.review` includes) shows whether Zoho and LAX are keeping up: the last inbound nightly run (Products seen, changed, left out; test artists are not counted as left out), the last nightly listing and Status check (drift found), the writes waiting to go to Zoho Products (depth, oldest waiting, dead-lettered with a link to Failed jobs in LAX Bid admin), the token (last good refresh, expiry, failed refreshes in a row) and three read-only drift lists, 25 per page: artworks whose Zoho Product is deleted, Zoho Products (originals) with no register entry, and originals whose Zoho Status is not the one their place calls for (`ZOHO_STATUS_FOR_OFFER` in `@auction/artwork-register-contracts`, the same table the writeback uses). With the sync off, or before the worker has reported, the tab says so.

The worker keeps one row in `zoho_sync_health` (migration 0366): the sync modes it started with, and the token refresh record. A failed refresh is recorded by code only (never Zoho's response). The second failure in a row logs `{ alert: "zoho_token_refresh_failing" }` at error level and the tab shows a danger notice; the next good refresh clears both. Anything older than a day without a good refresh while a sync is on shows as a warning.

Sentry cron monitors: add `zoho-artwork-nightly-check` (inbound, 02:30 London) and `zoho-listing-nightly-check` (listing and Status, 03:00 London) to `SENTRY_MONITOR_SLUGS` and create the monitors (daily schedule). A job checks in only when its slug is configured and `SENTRY_DSN_WORKER` is set; otherwise it runs unmonitored.

## Campaigns suppression (inbound)

LAX copies Zoho Campaigns unsubscribes and hard bounces into its own suppression list, so mail sent from LAX respects a choice made in Campaigns. Read-only towards Zoho.

**What it records.** An unsubscribe becomes `unsubscribed_marketing`: it stops alert mail (`shop-edition-available-notify`, `shop-release-alert`, `alert-digest`) and nothing else. An alert confirmation (`alert-confirm`) is never stopped by it, because it answers a request the person has just made. A hard bounce becomes `hard_bounce`. Soft or unlabelled bounces are skipped. An entry is only ever widened by the sync, never narrowed.

**Consent and lifts.** A Campaigns opt-out must not block alerts the person later asks for, and a lift must last. A lift is recorded per address hash in `zoho_campaigns_optout_lift` (`lifted_at`), kept apart from `email_suppression` because a lift can happen when there is no row yet. The sync skips a marketing opt-out dated at or before `lifted_at`; one with no readable time counts as old when a lift exists; a newer unsubscribe applies again. Bounces and complaints are never held back by a lift and never lifted. Only an entry with `source = 'zoho_campaigns'` and `reason = 'unsubscribed_marketing'` is ever removed.

One SQL function, `lift_zoho_campaigns_opt_out()` (migration 0323, `SECURITY DEFINER`), is the only writer of a lift: it records `lifted_at` (latest wins) and deletes only that kind of entry, under a per-address advisory lock shared with the sync. No role has `DELETE` on `email_suppression` for this; `api_app` and `worker_app` may `EXECUTE` the function, and the worker reads the lift table. A lift happens in the one "subscription became confirmed" step, on every path:

| Path | How it lifts |
|------|--------------|
| Bid confirm link; a signed-in Bid account turning alerts on (`PreferencesService`, `saveConfirmedForAccount`) | Bid API calls the function directly. |
| LAX Shop and lax.art confirm link; a signed-in account turning alerts on; a lax.art follow | `shop-api` writes the domain event `alert.subscription.confirmed` (address hash only). The worker projector `zoho_campaigns_opt_out_lift` calls the function. `shop_app` gets no new grant. |
| Staff, from the person's email panel | Same function, via `liftMarketingOptOut`. |
| Newsletter sign-up through LAX | The `zoho-campaigns-sync` job lifts once the address is pushed to the list. |
| Re-subscribe in Campaigns | The sync also reads the subscribed list (`status=active`, `subscribed_time`); a contact whose Campaigns opt-out is older than their subscribe time is lifted, dated at the subscribe time. A row with no subscribe time is skipped. Live mode only. |

A lift made in the same minute a person confirms is judged by the engine's clock, not Zoho's; a skew of seconds can at worst let an opt-out dated just after the lift through, which then stands as a new unsubscribe.

**Schedule and load.** Campaigns has no "changed since" filter, so every pass reads the unsubscribed, bounced and subscribed lists whole (200 per page, up to 500 pages each). It runs **daily at 03:15 London**, not hourly, to stay within Zoho's API allowance. Every row is applied on every pass, however old, because the upsert is idempotent: an unsubscribe that appears late in the list is still recorded. The watermark (`zoho_campaigns_suppression_state`) only feeds the summary's `due` count. No hourly need is documented; if one arises, add a page budget first and record the need here.

**Errors.** A non-2xx answer, a body whose `status` is not `success`, or a 200 with no `list_of_details` array stops the pass and lands in Failed jobs. Nothing is read as "an empty list".

| Variable | App | Purpose |
|----------|-----|---------|
| `ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE` | worker | `off` (default) \| `dry_run` \| `live`. `dry_run` reads Zoho and logs what it would record; `live` records it. |
| `ZOHO_CAMPAIGNS_LIST_KEY` | worker | The Campaigns list to read. Required once the mode is not `off`, with the Zoho OAuth trio. |

**Confirm in dry run before going live.** The adapter was written from the documented shape, not against the Campaigns sandbox. Run `dry_run` first and check each of these against real answers:

1. **Host.** `ZOHO_API_HOST` (EU: `https://www.zohoapis.eu`) serves `/api/v1.1/getlistsubscribers`. Campaigns has historically used its own host (for example `campaigns.zoho.eu`), so confirm which one answers with this OAuth token.
2. **Response shape.** `200 { "status": "success", "list_of_details": [ ... ] }`; the row fields (`contact_email`, `unsubscribed_time` / `bounced_time` / `subscribed_time`, `bounce_type`); that `status=active` returns subscribed contacts; the 1-based `fromindex` and `range` paging; and what an empty page or empty list returns. If a valid empty list omits `list_of_details`, the pass will fail and the adapter must be changed before live.
3. **OAuth scope.** The refresh token needs **`ZohoCampaigns.contact.READ`** in addition to the CRM scopes above. Without it the call fails with an auth error.

Roll out: sandbox `dry_run`, read the logged summary (`read`, `due`, `skipped`, `heldByLift`, `resubscribed`); sandbox `live`; production `dry_run`; production `live` with the owner's go.

## Ops scripts

```bash
pnpm --filter @auction/worker backfill:crm-users [--dry-run]
pnpm --filter @auction/worker reconcile:crm-links
pnpm --filter @auction/worker replay:crm-skipped
pnpm --filter @auction/worker zoho:catch-up-after-live --consumer <consumer> [--dry-run] [--limit N]
```

See [async-delivery-phase-two.md](../runbooks/async-delivery-phase-two.md) for rollout and dead-letter handling.
