# Clients who came from LAX Auctions

LAX Bid (London Auction Xchange LTD), Bid admin and the LAX Account issuer. Design for review;
nothing here is built yet. No production code changes in this PR.

Drawn screens: [`docs/design/mockups/lax-auctions-joined-via/`](mockups/lax-auctions-joined-via/README.md)
(the Clients list with its filter and column, the client page, and the dashboard strip, at 1440
and 375 px, light and dark, plus every state). Names, counts and dates in this document and the
mockups are illustrative: "Mon 11 Jan" stands for the day recording starts, and the screens are
drawn as if it were Fri 26 Feb.

## Summary

LAX Auctions is the auction site at auctions.lax.bid, run on ATG's white-label platform. People
sign in there with their LAX account: the site sends them to LAX Account, which signs them in and
hands ATG a short-lived token. A person without a LAX account creates one on the way. Today LAX
keeps no record of this. The sign-in logs a line and stores nothing, so staff can't tell which
clients came from LAX Auctions or who has started using it.

This design records three facts per person, on Bid's side, and shows them to the staff who
already see clients:

1. **Joined via LAX Auctions.** The account was created during a LAX Auctions sign-in. The date is
   the account's own creation date, which Bid admin already shows as "Joined".
2. **First signed in to LAX Auctions.** The first time LAX Account signed this person in to LAX
   Auctions, whether the account is new or years old. This is how existing lax.bid clients who
   start using LAX Auctions are counted.
3. **Last signed in to LAX Auctions.** The latest such sign-in.

Staff see them in three places, each built from a part Bid admin already uses:

- **Bid admin › Clients.** A "LAX Auctions" section in the filter sheet, a "First LAX Auctions
  sign-in" column with the joined fact under the date, and a team view, "Joined via LAX Auctions".
- **The client's page.** The header's Joined line adds "via LAX Auctions", and a "LAX Auctions"
  section in the side panel shows the first and last sign-in.
- **The Bid admin overview.** A "LAX Auctions" strip of two numbers for this week, each with its
  month figure as the hint. The first counts accounts that joined via LAX Auctions; the second
  counts existing accounts signing in there for the first time.

The rules underneath:

- **Bid owns the record.** It lives in one small table in Bid's database, next to the client list
  it filters.
- **Sign-in never waits for it.** A sign-in is recorded after the token is signed, by a call the
  issuer doesn't wait for. The joined fact is written with the account itself, in the same
  transaction, the way the sign-up legal record already is, so it can't be lost on its own.
- **One start date.** Nothing is recorded, and nothing is shown, until one setting names the day
  recording starts. That day is the "Recorded from" date on every screen.
- **No backfill.** No trustworthy source exists for earlier sign-ins, so an empty value reads "not
  recorded", never "no".
- **First-party and operational only.** Nothing goes to Zoho CRM, marketing attribution, analytics
  tools or ATG. No cookie, tag or tracker is added. Clients see no change in LAX Account or on
  LAX Auctions.

## Where things stand today (from the code)

| Area | Today | Files |
|---|---|---|
| LAX Auctions sign-in | `WhiteLabelSignInService.authorise` reads the issuer session, checks the subject (`usable`, email confirmed, usable for the platform), applies the two-step policy, asks Bid for the bidder's details, then signs the platform's JWT (`sub` = the confirmed email) and redirects with step `token_issued`. Suspended, staff, details-required, unverified and deleting accounts never get a token. The route logs the step and subject id. Nothing is stored. Mounted only while `ATG_SSO_ENABLED` is on. | `apps/auth/src/services/white-label-sign-in/white-label-sign-in.service.ts`, `apps/auth/src/routes/white-label-sign-in.routes.ts`, `apps/auth/src/container/mount-white-label-sign-in.ts` |
| Bid's part of the sign-in | `/auctions-sign-in` on lax.bid signs the person in to Bid, asks for a missing name or mobile, or explains a refusal, then hands back to the issuer. With no issuer session it sends the person to a fresh issuer sign-in, `next` pointing back to itself. | `apps/web/src/app/(task)/auctions-sign-in/page.tsx`, `apps/web/src/lib/auth/auctions-sign-in.ts` |
| Bid tells the issuer who the bidder is | The issuer asks Bid over the internal identity boundary with machine credentials (`GET` bidder profile). The route sits under the shared `/internal/identity` prefix and adds the machine check on its own subroute. It records nothing. | `apps/auth/src/infrastructure/http-auctions-bidder-reader.ts`, `apps/api/src/routes/internal-identity-auctions-bidder-profile.routes.ts` |
| Why a person is at the hosted pages | `hosted_context=auctions` rides on Bid's authorize request when `next` is the LAX Auctions sign-in page. The hosted login and sign-up pages honour it only for the Bid client's own resumable request, and it survives the switch from "Sign in" to "Create account". It changes wording only and grants nothing. | `apps/web/src/lib/bff/auth-entry-intent.server.ts`, `packages/identity-contracts/src/hosted-context.ts`, `packages/auth/src/hosted-auth/flow-context.ts`, `packages/auth/src/hosted-auth/pages/sign-up.ts` |
| Recording a fact at account creation | The hosted pages add `legalAcceptance: { product }` to the email sign-up body and to Google or Apple `additionalData`. The issuer's adapter writes the record in the same transaction as the user row, because a write in `user.create.after` could fail on its own. Every account is created through that one `user` insert (magic link has sign-up off; passkeys add to an existing user). | `packages/auth/src/auth-hooks/legal-acceptance.ts`, `packages/auth/src/hosted-auth/browser/legal-acceptance.ts`, `apps/auth/src/infrastructure/user-creation-records-adapter.ts` |
| Identity to Bid | Identity writes lifecycle events (`user.registered`, `user.identity_merged`, `user.identity_deleted` and others) to `identity_lifecycle_outbox`. The worker relays them into `domain_events`. Bid projectors build `bid_user_profile` and `bid_identity_directory` from them. Products never read Identity tables. | `packages/identity-db/src/schema/outbox.ts`, `apps/worker/src/repositories/drizzle-identity-outbox-relay.repository.ts`, `apps/worker/src/projectors/bid-profile-provisioning.ts`, `apps/worker/src/projectors/bid-identity-directory.ts`, `docs/architecture/09-lax-identity-boundary.md` |
| Sign-up source | No field records where an account was created. The closest are `bid_user_profile.signup_persona` (individual or organisation, shown as "Signed up as") and `subject_legal_acceptance.product` (`bid` for lax.bid and LAX Auctions alike). | `packages/db/src/schema/bid-user-profile.ts`, `packages/identity-db/src/schema/legal-acceptance.ts` |
| ATG data | The worker reads auctions, lots and sale results. Results carry ATG's own winning bidder id, which maps to no LAX account; bidder names are removed before storage. No registrations read exists. | `apps/worker/src/integrations/atg/atg-gateway.ts`, `docs/integrations/atg.md` |
| Clients list | `/admin/clients` reads `GET /admin/users`. The SQL (`buildAdminUserListWhere`) runs over `bid_identity_directory` joined to `bid_user_profile`. Columns: Client, Account, Identity, Signed up as, Two-step (hidden by default), Joined (sortable, newest first by default). Views All, Active, Suspended, plus three team views. The filter sheet has radio sections (Identity, Email, Signed up as) and a Joined date range with presets. | `apps/web/src/components/admin/people/clients-staff-list.tsx`, `apps/web/src/lib/admin/people/clients-staff-list.vm.ts`, `packages/persistence/src/repositories/admin-user-list-sql.ts`, `packages/staff-ui/src/data/filter-sheet.tsx` |
| Who sees clients | The page and the API need `client.read` or `platform.admin.full`: Administrator and Client services. | `packages/types/src/admin-access.ts` (`USERS_DIRECTORY_ACCESS`), `packages/types/src/role-policy/staff-capability-matrix.ts` |
| Clients export | Columns from `id` to `updated_at`, dates as ISO strings like the other Bid exports, built from the same filters as the list. | `packages/exports/src/providers/clients.provider.ts`, `packages/exports/src/providers/map-export-clients-filters.ts` |
| Client page | Header meta: Email and Joined (`StaffDate` with time). Tabs: Overview, Won lots, Bids, Payments. The Overview holds the summary, then kit `Section`s with `KeyValueList`s (Profile, Security and verification, Sign-in methods). The side panel, "Account context", holds the Organisations `Section`. | `apps/web/src/components/admin/people-detail-shell.tsx`, `apps/web/src/components/admin/admin-client-detail-tabs.tsx`, `apps/web/src/components/admin/admin-user-profile-panel.tsx`, `apps/web/src/components/admin/user-detail-context-rail.tsx` |
| Overview (dashboard) | In order: the header (Customise), attention lists (Client messages, Data requests, Sales on ATG, Failed jobs), Your work, Your numbers (a kit `MetricStrip` with a period caption and the 7/30/90 day menu), then Upcoming sales, Saleroom pulse and Recent activity. Each block is a widget with a capability requirement, listed in Customise. Client services shares its numbers with Fulfilment, which has no `client.read`. | `apps/web/src/components/admin/personal-dashboard/personal-dashboard.tsx`, `apps/web/src/components/admin/personal-dashboard/customise-panel.tsx`, `apps/web/src/lib/admin/dashboard-access.ts`, `packages/staff-ui/src/display/metric-strip.tsx` |
| Erasure, merge, download my data | Bid's anonymisation policy lists every personal-data table with its treatment. `user.identity_merged` folds a retired subject into the surviving one, and `bid_identity_directory.identity_created_at` keeps each account's creation time. Bid's "download my data" has a bidder profile category. | `apps/worker/src/anonymisation/bid-personal-data-policy.ts`, `apps/worker/src/projectors/bid-identity-directory.ts`, `apps/api/src/subject-export/categories/bidder-profile.category.ts` |
| Time zones | `@auction/datetime` has `startOfDay(instant, zone)`; there is no zoned start of week or month yet. | `packages/datetime/src/day-zoned.ts` |
| Privacy notice | Section 4 says sales on auctions.lax.bid run on ATG's platform, and that signing in there with a LAX account passes ATG the person's name, email, phone and country. "Technical and usage information" lists session data and security logs. | `apps/web/src/app/(marketing)/privacy/page.tsx` |

## Decisions at a glance

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| 1 | Where the record lives | A Bid-owned table, `lax_auctions_use`, in Bid's database: one row per person, keyed by Identity subject id, three timestamps and nothing else. | A: columns on `bid_user_profile` (a hot row shared by every profile write). B: an Identity table (Bid's list, filters, counts and export run in Bid's database and can't read Identity tables). |
| 2 | Recording a sign-in | After the token is signed, the issuer tells Bid "this subject signed in to LAX Auctions". One internal call over the machine-credential boundary it already uses for the bidder read. The issuer doesn't wait for it (2-second timeout); a failure is logged with a cause code. Bid stamps the time itself and keeps the earliest as first and the latest as last. | A: an Identity outbox event per sign-in (builds a sign-in history nobody needs). B: await the call before redirecting (sign-in slows or fails when Bid blips). |
| 3 | Recording "joined via LAX Auctions" | The hosted pages add a `signUpVia` marker when the trusted `hosted_context=auctions` is present. The issuer writes the `user.lax_auctions_joined` outbox event in the same transaction as the user row, beside the legal record. The worker relays it and a Bid projector sets `joined_at`. | A: write it after the user row commits (a lost write would turn a new client into an "existing account" for good). B: a field on `user.registered` (strictly parsed and fed to the CRM sync, so every consumer changes). C: infer it from timing (miscounts people who join on lax.bid and go to LAX Auctions the same day). |
| 4 | One start date | One setting, `LAX_AUCTIONS_RECORDING_FROM`, read by Bid's API and worker. Until it is set, Bid records nothing and every LAX Auctions element in Bid admin is hidden. Bid ignores sign-ins before it and joined events for accounts created before it. It is set only once both writers are live, and the API returns it as the "Recorded from" date. | Turn each writer on as it ships (an account created between the two goes live as "existing" for good). |
| 5 | What "signed in" means | LAX Account issued the LAX Auctions token. Refused sign-ins never count. Whether ATG then accepted the token, and what the person does on ATG, is not visible to LAX. | Count every attempt (would count refusals and bots). |
| 6 | Backfill | None. Logs are not a record. ATG's winning bidder id maps to no LAX account. The legal record's product is `bid` for lax.bid and LAX Auctions alike. | Seed from whatever log lines survive (an incomplete history read as complete is worse than none). |
| 7 | Clients list | A "LAX Auctions" radio section in the filter sheet, after "Signed up as", and a "First LAX Auctions sign-in" range after "Joined". A "First LAX Auctions sign-in" column that shows and sorts by that one date, with "Joined via LAX Auctions" under it when true. One team view, "Joined via LAX Auctions". | A: a badge in the Client cell (it is not a status). B: a tab (tabs are account standing). |
| 8 | Client page | The header's Joined line adds "· via LAX Auctions". A "LAX Auctions" section in the side panel with first and last sign-in, built like the Organisations section. | A: a row in the Overview's Profile section (it is about where the person comes from, not their profile). B: header only (no room for the sign-in dates). |
| 9 | Overview | A "LAX Auctions" widget: a kit `MetricStrip` of two numbers, placed straight after Your numbers. The caption names the week; each cell's hint gives the month. Hidden until recording starts, and listed in Customise. | A: tiles inside Your numbers (that strip follows the 7/30/90 day menu and the role's profile). B: a separate card design (a second way to show numbers on one page). |
| 10 | Who sees it | Everyone who can open Clients (`client.read` or `platform.admin.full`: Administrator and Client services). The widget is gated on the same requirement, not on the role's profile, so Fulfilment doesn't get it. | Show the widget to every staff role (counts about clients for roles that can't open the list). |
| 11 | Export | Three columns appended at the end, ISO like the other dates in the file: `lax_auctions_joined_at`, `lax_auctions_first_signed_in_at`, `lax_auctions_last_signed_in_at`. The new filters apply to the export too. Who may export clients doesn't change. | A separate LAX Auctions export (a second file for facts staff want beside the rest). |
| 12 | Deleted, merged, organisations | Erasure deletes the row. A merge folds the retired account into the surviving one (earliest first, latest last); "joined" follows the account created first. Records are per person, never per organisation. | Keep anonymous rows after erasure (a retention question for no staff need). |
| 13 | Privacy | First-party and operational: no third parties, no cookies or tags, not used to pick people for marketing. "Download my data" includes it. The privacy notice gains one sentence, worded by the lawyer. | Gate it behind cookie consent (it isn't browser tracking, and consent would make the record unreliable for client service). |
| 14 | Naming | Staff copy says "LAX Auctions" for the site, as the ATG card on the sale page already does ("Open on LAX Auctions"). "ATG" stays the word for the platform a sale runs on. | "ATG white-label" (not what the client saw or what support hears). |

## Decision 1. The record

```sql
CREATE TABLE "lax_auctions_use" (
  "subject_id"          text PRIMARY KEY,
  "joined_at"           timestamp with time zone,  -- account created during a LAX Auctions sign-in
  "first_signed_in_at"  timestamp with time zone,  -- first LAX Auctions token for this person
  "last_signed_in_at"   timestamp with time zone,  -- latest LAX Auctions token
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"          timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "lax_auctions_use_has_fact"
    CHECK ("joined_at" IS NOT NULL OR "first_signed_in_at" IS NOT NULL),
  CONSTRAINT "lax_auctions_use_sign_ins_together"
    CHECK (("first_signed_in_at" IS NULL) = ("last_signed_in_at" IS NULL)),
  CONSTRAINT "lax_auctions_use_sign_in_order"
    CHECK ("first_signed_in_at" IS NULL OR "last_signed_in_at" >= "first_signed_in_at")
);
CREATE INDEX "lax_auctions_use_joined_idx" ON "lax_auctions_use" ("joined_at")
  WHERE "joined_at" IS NOT NULL;
CREATE INDEX "lax_auctions_use_first_signed_in_idx" ON "lax_auctions_use" ("first_signed_in_at")
  WHERE "first_signed_in_at" IS NOT NULL;
```

- **Why Bid.** LAX Auctions is a Bid product: the bidder details on its token come from Bid, and
  only Bid admin reads the facts. The list filter, counts, sort and export are SQL over
  `bid_identity_directory` and `bid_user_profile`, and this table joins them on the subject id.
  Identity keeps owning accounts and sessions.
- **No personal data beyond the subject id and three times.** No email, IP address, device, ATG
  id or token.
- **No foreign key.** The joined event can arrive before Bid has provisioned the profile, and a
  merge reads the retired row before it goes. Deletion is explicit (decision 12) and listed in the
  anonymisation policy.
- **Grants.** The API role inserts and updates (the internal sign-in route). The worker role
  inserts, updates and deletes (the projector and the anonymisation). The migration contract test
  probes both.
- **Retention.** Kept while the account exists. Deleted with it.
- **The rule, in one place.** A pure function in `@auction/domain` folds facts into a row:
  first sign-in = the earliest seen, last sign-in = the latest seen, joined is set once and never
  moves. The SQL upsert mirrors it with `least` and `greatest`, and a parity test keeps the two in
  step.

## Decision 2. Recording a sign-in

```
authorise(...)                                   apps/auth
  ... checks pass, bidder ready
  jwt = signer.sign(claims)
  recorder.signedIn(subjectId)   ── not awaited ──►  POST /internal/identity/lax-auctions/sign-ins
  return redirect(platformSignInUrl)                     { subjectId }
                                                         apps/api: upsert lax_auctions_use, at = now()
```

- **Port.** `LaxAuctionsSignInRecorder` in `white-label-sign-in.ports.ts`, next to the bidder
  reader. The service calls it only on `token_issued`. The HTTP adapter reuses the identity
  machine client (`identity-machine-http.ts`), with a POST beside the existing GET, a 2-second
  timeout and no retry.
- **Never blocking.** The service starts the call and returns the redirect. The promise is
  caught and doesn't depend on the request staying open. A failure is logged as
  `white_label_sign_in_record_failed` with a cause code (`timeout`, `network`, `rejected`,
  `invalid_response`) and the subject id, never the email or token. A counter feeds the auth
  metrics so a run of failures is visible.
- **Bid's route.** Under `/internal/identity`, with the machine check added on its own subroute
  (`routes.use(SUBROUTE, createIdentityMachineAuth(env))`), as the bidder-profile route does,
  because the prefix is shared. The body holds only the subject id, validated with a schema in
  `@auction/identity-contracts`. Bid stamps the time with its own clock, so the two services'
  clocks never need to agree. The route answers `204` and records nothing when:
  - recording hasn't started (decision 4);
  - the subject has no Bid profile (staff and unknown subjects are not clients);
  - the subject is retired by a merge (`merged_into_subject_id` is set), so a call already in
    flight during a merge can't leave a stray row.

  It is idempotent: the same call twice only moves "last".
- **What a lost call costs.** One sign-in isn't recorded. The person's next sign-in sets "last".
  "First" is late only if the very first sign-in was the lost one.
- **Volume.** One small upsert per issued token. The authorise route is already rate-limited.

## Decision 3. Recording "joined via LAX Auctions"

- **Hosted pages.** When `view.flow.context === "auctions"`, the login and sign-up pages render
  `data-sign-up-via="lax_auctions"` on their root. The browser script adds
  `signUpVia: "lax_auctions"` to the email sign-up body and to the social sign-in
  `additionalData`, next to `legalAcceptance`. Any other value is ignored.
- **Issuer.** The user-insert adapter that already writes the legal record reads the marker the
  same way (the sign-up body for `/sign-up/email`, the OAuth state for Google and Apple). When it
  is present it inserts the `user.lax_auctions_joined { subjectId, joinedAt }` outbox row in the
  same transaction as the user row, with `joinedAt` the user row's `createdAt`. A unique partial
  index on the outbox (as for `user.registered`) makes it once per account.
  - Because it is written only by the user insert, the marker can only ever mark a new account. A
    marker on a sign-in to an existing account does nothing.
  - It adds one row to a transaction that already writes the user and the legal record, on the
    same database. It can fail only when the user row would fail too.
  - PR 4a confirms the outbox publisher runs on the adapter's transaction executor.
- **Relay and projector.** The relay does not add the type to its idempotent set: the set only
  matters where `domain_events` has a unique index for the type, and the outbox's own unique index
  and the relay's single pass already keep it to one copy. A new projector,
  `lax_auctions_use`, with its own cursor, handles `user.lax_auctions_joined`,
  `user.identity_merged` and `user.identity_deleted`. It sets `joined_at` only when it is empty
  and only for accounts created on or after the start date.
- **Where the new event type is listed.** The publisher's switch,
  `domain-event-labels.ts` ("Joined via LAX Auctions", so the audit log never shows a raw type)
  and `integration-payload-mask.ts`. It is left out of the Zoho CRM allowlist and the CRM event
  mappers on purpose, and a test proves it never reaches them.
- **A hint, not an audit record.** The marker comes from the browser's request, like the legal
  acceptance product. It is right for counting where clients come from, and it is not evidence of
  anything.

## Decision 4. One start date

- `LAX_AUCTIONS_RECORDING_FROM` is an ISO date-time in the API and worker settings, the same value
  in both. Empty means not started.
- While it is empty:
  - the sign-in route records nothing;
  - the projector skips joined events;
  - the API's summary answers "not started";
  - Bid admin hides the filter section, the column, the client page section and the overview
    widget.
- Once set:
  - sign-ins are recorded;
  - joined events count for accounts created at or after the date;
  - every screen shows "Recorded from {date}".
- It is set after both writers (PRs 3 and 4) are live, so no account created after the date can
  miss its joined fact.

## Scenarios

| Scenario | What is recorded | What staff see |
|---|---|---|
| New person on LAX Auctions, creates an account with email, confirms it, adds their mobile, reaches ATG | joined (account creation time), first and last sign-in | Column: "Thu 25 Feb", "Joined via LAX Auctions" under it. Header: "Joined Thu 25 Feb, 21:06 GMT · via LAX Auctions". Section: first and last sign-in. |
| Same, with Google or Apple | Same; the marker rides in the OAuth state | Same |
| Creates the account on LAX Auctions but never finishes (email not confirmed, details abandoned) | joined only | Column: "Not yet", "Joined via LAX Auctions" under it. Counted in "Joined via"; matched by "No sign-in yet". |
| Joined via LAX Auctions, later uses lax.bid, LAX Account or LAX Shop | No change; those sign-ins are not LAX Auctions sign-ins | Unchanged |
| Existing lax.bid client signs in to LAX Auctions for the first time | first and last sign-in | Column: the date. Counted in "Existing accounts, first sign-in". |
| Existing client already signed in on LAX Account in that browser | Same (no sign-in screen, still a token) | Same |
| On LAX Auctions, chooses "Use another account" and signs in to an existing one | first and last sign-in for that account; the marker does nothing without a new account | As an existing account |
| Signs up on lax.bid itself, later goes to LAX Auctions | first and last sign-in only | As an existing account |
| Sign-in refused: suspended, staff, email not confirmed, account being deleted, service unavailable | Nothing | Nothing changes |
| The issuer can't reach Bid for the record (timeout, Bid restarting) | That sign-in only is lost; logged with a cause code | The next sign-in updates "last" |
| Sign-ins or sign-ups before the start date | Nothing | "Not recorded"; the screens say when recording started |
| Two LAX accounts merged | The retired account's times folded into the survivor; "joined" follows the account created first | One row on the survivor |
| A sign-in call for the retired account arrives during the merge | Ignored (the route skips retired subjects) | — |
| Account deleted (erasure) | Row deleted | Gone from the list; past counts drop by one |
| Deletion requested but not done | Kept; new sign-ins are refused | The list's existing "Deletion requested" badge |
| Person changes their email | Same subject, same row. ATG keys its bidder by email, so ATG may see a new bidder; LAX's record doesn't change | Unchanged |
| Member of an organisation | Recorded for the person, whoever they act as on lax.bid; LAX Auctions bids as the person | On the person, not the organisation |
| Signs in to LAX Auctions with an ATG or the-saleroom account, or through ATG's own sign-in | Nothing: LAX never sees it | Nothing |
| Two tabs, two sign-ins a minute apart | Two upserts; first unchanged, last moves | Only "last" changes |
| Clocks around the change to BST | Stored in UTC; shown in London time with GMT or BST; week and month edges in London time | "Sun 28 Mar, 00:30 GMT", then "Sun 28 Mar, 02:30 BST" |

## Decision 5–6. What the numbers mean, and when they start

- "Signed in" means LAX issued the LAX Auctions token. Registering for a sale or bidding happens on
  ATG and isn't visible.
- An empty value is "Not recorded", never "Never": before the start date nothing is known.
- The start date shows once on each screen that has the facts: the filter section's hint, the
  client page section's description, the overview strip's caption. It is not repeated in cells.

## Decision 7. Clients list

- **Filter sheet.** A radio section, "LAX Auctions", after "Signed up as". It uses the same kit
  radio group as the sections above it:
  - Any (default)
  - Joined via LAX Auctions (`laxAuctions=joined`: `joined_at` is set)
  - Existing accounts, first sign-in (`laxAuctions=existing`: a first sign-in and no joined fact)
  - Any LAX Auctions sign-in (`laxAuctions=signed_in`: a first sign-in)
  - No sign-in yet (`laxAuctions=none`: no first sign-in. This includes accounts that joined there
    but haven't finished, and everyone from before the start date.)

  Hint under the options: "Recorded from Mon 11 Jan."
- **Date range.** "First LAX Auctions sign-in" (`laxFirstFrom`, `laxFirstTo`), after "Joined",
  with the kit date-range presets plus "This week" and "This month" (London calendar).
- **Chips.** "LAX Auctions: joined via", "LAX Auctions: existing accounts", "LAX Auctions: any
  sign-in", "LAX Auctions: no sign-in yet", and the range, worded like the Joined chip ("First LAX
  Auctions sign-in Mon 22 Feb to Sun 28 Feb", "… from Mon 22 Feb", "… until Sun 28 Feb"). These
  are the kit's neutral filter chips, like the others on this list.
- **Column** "First LAX Auctions sign-in", 168 px, `hideBelow: "lg"`, sortable (newest first,
  empty last). It goes after "Two-step" and before "Joined".
  - The cell shows the date it sorts by, in the list date style ("Wed 24 Feb"). The full London
    time is on hover and in `<time datetime>` (TBL-13).
  - When the account joined there, a muted second line reads "Joined via LAX Auctions". The date
    isn't repeated, because the Joined column already shows it.
  - Joined but no sign-in yet: "Not yet", with the same second line.
  - Nothing recorded: a muted "—" with the screen-reader text "Not recorded".
- **Team view** "Joined via LAX Auctions" (`laxAuctions=joined`), after the existing three.
- **Phones.** On the stacked row, the meta lines read "First LAX Auctions sign-in Wed 24 Feb" and
  "Verified · Joined Thu 25 Feb via LAX Auctions". Joined there but not finished: the first line
  reads "No LAX Auctions sign-in yet". With no record, the first line is left out and the Joined
  line is as today.
- **Display.** The column can be hidden like any other; the choice is remembered (TBL-12).
- **API.**
  - `GET /admin/users` gains the `laxAuctions`, `laxFirstFrom` and `laxFirstTo` filters and the
    `lax_first_desc` sort. They are added to `buildAdminUserListWhere` and
    `buildAdminUserListOrderBy`, beside the existing ones.
  - Rows gain `laxAuctionsJoinedAt`, `laxAuctionsFirstSignedInAt` and
    `laxAuctionsLastSignedInAt`.
  - The only change to the query is a `LEFT JOIN lax_auctions_use` on the subject id.

## Decision 8. The client's page

- **Header.** Joined: "Thu 14 Jan, 04:49 GMT · via LAX Auctions" when joined there; unchanged
  otherwise. This is the only place the page says how the person joined.
- **Side panel section "LAX Auctions"**, after Organisations. Same anatomy as Organisations: a kit
  `Section` with a title and description, and a `KeyValueList` body.
  - Description: "Sign-ins through LAX Account, recorded from Mon 11 Jan."
  - First signed in: "Thu 14 Jan, 04:53 GMT".
  - Last signed in: "Wed 24 Feb, 19:12 GMT".
  - Joined but no sign-in yet: First signed in reads "Not yet". A note under it reads "They
    haven't finished signing in to LAX Auctions." There is no Last row.
  - No record: the kit `EmptyState` (h3), "No LAX Auctions sign-in", with the description "No
    sign-in since recording started." (The start date is already in the section's description.)
- **Phones.** The side panel stacks under the tab content as it does today.
- **Audit log.** The joined event appears with the label "Joined via LAX Auctions". Sign-ins don't
  appear, because they are not events.

## Decision 9. Overview widget

- **Component.** A kit `MetricStrip`, the same as Your numbers, with two cells:

  | Cell | Value | Hint | Link |
  |---|---|---|---|
  | Joined via LAX Auctions | joined this week | "23 this month" | Clients, `laxAuctions=joined`, Joined range = this week |
  | Existing accounts, first sign-in | existing accounts first signed in this week | "31 this month" | Clients, `laxAuctions=existing`, first sign-in range = this week |

- **Caption and action.**
  - Caption: "LAX Auctions this week, from Mon 22 Feb. Recorded from Mon 11 Jan."
  - Action: "Open in Clients", which opens the "Joined via LAX Auctions" team view.
  - The caption and action sit in the strip's own period line, where Your numbers has its period
    and menu.
- **Periods.** The week starts Monday 00:00 and the month the 1st 00:00, London time, and both run
  to now. Your numbers keeps its rolling 7/30/90 day menu. That menu isn't reused here because
  "this week" and "this month" are what the counts are for.
- **Order.** Straight after Your numbers, so the page still reads "your work, then the numbers".
- **Counts match the list.** The API computes them with the list's own `buildAdminUserListWhere`
  plus the new clauses. A count therefore always equals the number of rows its link opens: merged,
  deleted or staff subjects are left out the same way.
  - Joined: `joined_at` in the period.
  - Existing accounts, first sign-in: `first_signed_in_at` in the period and no joined fact, so
    nobody is counted twice.
- **States.**
  - Loading: the strip's own placeholders.
  - Couldn't load: each cell shows the kit's "—" with the hint "Couldn't load". The rest of the
    overview is unaffected.
  - Zero: "0", with the hint, and no link (an empty list is not worth a click).
  - Recording not started: the widget isn't shown.
- **Customise.** Listed as "LAX Auctions", with the description "Accounts that joined via LAX
  Auctions, and existing accounts signing in there, this week." Only roles that may see it get it.
- **API.** `GET /admin/clients/lax-auctions-summary` returns the four counts, the period starts
  and the start date, under the same capability as the list. The London week and month edges come
  from two new helpers in `@auction/datetime` (zoned start of week and of month, beside
  `startOfDay`), tested either side of both BST changes.

## Decision 10–11. Roles and export

| | Clients list, filter, column | Client page | Overview widget |
|---|---|---|---|
| Administrator | Yes | Yes | Yes |
| Client services | Yes | Yes | Yes |
| Every other role (Sales manager, Saleroom clerk, Cataloguer, Specialist, Finance, Fulfilment, Compliance, Read-only) | No (can't open Clients today) | No | No |

- **Export.** Three columns appended after `updated_at`, empty when not recorded, ISO like the
  file's other dates. The new filters pass through `exportClientsFiltersSchema` and
  `mapExportClientsFilters`, so the CSV matches the list's count. Who may export clients is
  unchanged.

## Decision 12. Deleted accounts, merges and organisations

- **Erasure.** On `user.identity_deleted` the projector deletes the row.
  `bid-personal-data-policy.ts` lists `lax_auctions_use` with treatment `delete`, as it does the
  address book and preferences, so the policy's contract test covers it. Counts are live, so a
  deleted person drops out of past weeks too.
- **Merge.** On `user.identity_merged`, the retired row folds into the surviving one:
  - first sign-in = the earlier of the two;
  - last sign-in = the later of the two;
  - joined follows whichever account was created first. The projector compares
    `bid_identity_directory.identity_created_at`, which the directory keeps for both accounts
    through a merge.

  The retired row is deleted. The sign-in route ignores retired subjects (decision 2).
- **Organisations.** LAX Auctions bids as the person, and the token carries the person's email, so
  records are per person. The organisation's page doesn't change.
- **Staff.** Refused at LAX Auctions, so never recorded.

## Decision 13. Privacy, and what this is not

- **Purpose.** Client service, and knowing how many clients LAX Auctions brings in. It is not
  marketing targeting, and it is not sent anywhere.
- **No third parties.**
  - The new event never reaches Zoho CRM or Campaigns.
  - The record is not added to `marketing_attribution`.
  - Nothing reaches ATG beyond what the sign-in already sends.
  - No cookie, pixel or analytics tag is added.
- **Download my data.** Bid's bidder profile category gains three fields, `laxAuctionsJoinedAt`,
  `laxAuctionsFirstSignedInAt` and `laxAuctionsLastSignedInAt`, named and formatted like the
  category's other fields. They are empty when nothing is recorded.
- **The person sees nothing new.** No change in LAX Account, on lax.bid or on LAX Auctions. The
  record is only for staff, and the person gets it through "download my data".
- **The privacy notice.** Section 4 gains one sentence. The direction is "we record when your
  account was created through auctions.lax.bid, and when you first and last signed in there with
  your LAX account, to support you and to understand how our sites are used". The lawyer settles
  the exact wording.

## How this fits the rest of Bid admin

Each part of this design uses something Bid admin already has, so nothing here is a one-off:

- **Clients list.**
  - The filter is one more radio section in the kit filter sheet.
  - The range uses the same date-range control and presets as Joined.
  - The chips are the list's neutral filter chips.
  - The team view joins the three already there.
  - The column follows the list's sort conventions: a visible sortable column, newest first, empty
    last.
  - The new SQL clauses go in `buildAdminUserListWhere` beside the existing ones, so the list, its
    export and the overview counts share one definition.
- **Client page.** The new section has the same anatomy as Organisations (kit `Section`, title,
  description, `KeyValueList`, kit `EmptyState` when empty). The joined fact sits in the header's
  existing Joined item, the one place the page dates the account.
- **Overview.**
  - The widget is the same `MetricStrip` as Your numbers: same caption line, cells, hints and
    links.
  - It sits with the numbers, after the work.
  - It can be hidden in Customise like every other block.
  - It is gated on a capability, as the other widgets are.
  - The "Sales on ATG" attention list is untouched. That block is work to do. This one is a
    number to read.
- **Exports.** Columns appended at the end, ISO dates like the rest of the file.
- **Download my data and erasure.** Fields added to the existing bidder profile category, and one
  `delete` entry in the anonymisation policy, the same as the other person-only tables.
- **Words.**
  - "LAX Auctions" names the site everywhere in Bid admin, as the ATG card does. "ATG" names the
    platform.
  - "First signed in" is the one phrase for the first sign-in.
  - "Existing accounts, first sign-in" is the one phrase for the second count.
  - "Joined via LAX Auctions" is the one phrase for the joined fact.
- **No fact twice on a screen.**
  - The joined date lives in the Joined column and the header.
  - The first-sign-in date lives in its own column and the side panel.
  - The start date appears once per screen.
- **LAX Account and the client's side.** No change. The facts are staff-only.

Things in Bid admin today that differ from these patterns. They are follow-ups, outside this
design's build:

1. **Date presets.** The kit's date-range presets (in the filter sheet and `DateRangeFilter`)
   mark the selected preset with the primary button. The kit's pill chip (ink edge, selected fill,
   bold) is the agreed control for a pressed choice. The mockups draw the chip.
2. **Calendar presets.** The kit has no "This week" or "This month" preset. Adding them to the
   shared presets (London calendar) helps every list with a date range, not only this one.
3. **Export dates.** Bid's CSV exports write ISO timestamps, while the staff standard names
   `formatStaffExportDate` ("24 Oct 2026") for files staff download. One rule should be chosen for
   all exports.
4. **Profile creation time.** `bid_user_profile.created_at` can be the moment Bid first saw a
   person rather than the account's creation. Anything that wants the account's age should read
   `bid_identity_directory.identity_created_at`, as this design does.
5. **Numbers on the overview.** Your numbers names no period on each cell, only in its caption.
   This design follows that. If cells ever carry their own period, both strips should change
   together.

## Tests

- **Domain (unit).**
  - The fold rule:
    - first keeps the earliest and last the latest, in any order;
    - first and last are set together;
    - joined never moves;
    - the merge fold, with "joined follows the account created first".
  - London week and month edges either side of the BST changes in March and October.
- **Persistence (integration, CI database).**
  - The upsert matches the domain rule (parity test).
  - Concurrent upserts for one subject keep the right first and last.
  - Each list filter value, including `none` taking in joined-but-not-finished accounts.
  - The sort with empty values last.
  - The summary counts equal the filtered list's totals at the period edges, including a merged
    and a deleted subject.
  - The migration contract test: columns, checks, indexes, API and worker grants.
- **Auth.**
  - The service calls the recorder only on `token_issued`.
  - A recorder that throws, rejects or hangs never changes or delays the redirect.
  - Logs carry the cause code and subject id, never the email or token.
  - The joined outbox row is written in the user-insert transaction, once per account.
  - It is rolled back with the user row and is never written for an existing account.
  - Any marker value other than `lax_auctions` is ignored.
- **Hosted pages.** `data-sign-up-via` is rendered only when the context is `auctions`. The marker
  survives the switch from login to sign-up and the Google and Apple round trip.
- **API.**
  - The internal route:
    - machine credentials on its own subroute;
    - schema validated;
    - Bid's own clock;
    - `204` with nothing recorded before the start date, for staff, unknown and retired subjects.
  - The list filters, the summary and the export columns.
  - Role tests: Client services yes, Fulfilment no, for the list and the summary.
- **Worker.**
  - The projector handles joined, merge and delete, and skips accounts created before the start
    date.
  - Replaying an event changes nothing.
  - The anonymisation policy's contract test includes the table.
  - The event is excluded from the CRM and Zoho mappers.
- **Download my data.** The category shows the three fields, empty when there is no record.
- **UI.**
  - The list, filter sheet, client page and overview widget in every state, at 1440 and 375,
    light and dark, axe clean, matched against the drawn screens.
  - Nothing LAX Auctions shows before the start date.
- **End to end on test.**
  1. Create an account from a private-test LAX Auctions link. Joined is set, and the first sign-in
     is set once the details are done. Each shows in the list, on the page and in the widget.
  2. Sign in with an existing account. The first sign-in is set and it counts as existing.

  Where the test site has no LAX Auctions sign-in, a seed fixture gives three made-up clients: one
  joined there, one existing account that signed in, and one joined but not finished.

## PR plan

Small PRs. "IR" means the PR gets an independent review before merge.

| PR | Scope | After | IR |
|---|---|---|---|
| 1 | Bid storage: migration with rollback and contract test, the fold rule in `@auction/domain`, repository upsert with parity test, the start-date setting, anonymisation policy entry, download-my-data fields. No visible change. | – | Yes (personal data, migration) |
| 2 | Bid internal route `POST /internal/identity/lax-auctions/sign-ins` and its contract in `@auction/identity-contracts`. | 1 | Yes (security boundary) |
| 3 | Issuer: the sign-in recorder port and HTTP adapter (machine POST, 2-second timeout), not awaited, cause-coded logs and counter. | 2 | Yes (sign-in path) |
| 4a | Issuer: the hosted-page marker (email, Google, Apple), the joined outbox row in the user-insert transaction, the outbox index, the event contract. | – | Yes (sign-up path) |
| 4b | Worker: relay set, the `lax_auctions_use` projector (joined, merge, delete), labels and mask, CRM exclusion test. | 1, 4a | Yes |
| 5 | Bid API: list filters and sort in `buildAdminUserListWhere`, the summary endpoint, the zoned week and month helpers in `@auction/datetime`, export columns and filters. | 1 | Yes (new staff read of personal data) |
| 6a | Bid admin › Clients: filter section, range, chips, column, team view, phone rows, seed fixture. | 5 | – |
| 6b | Client page: header Joined line and the side panel section. | 5 | – |
| 6c | Overview: the `lax-auctions` widget, Customise entry and access rule. | 5 | – |
| 7 | **Waits on ATG:** a registrations count on the sale's ATG card, only if ATG's answer allows it (see "Not covered here"). | ATG's answer | – |
| 8 | **Waits on the lawyer:** the privacy notice sentence. | Lawyer's wording | – |

PRs 1 and 4a can start together. After PR 1, PRs 2, 4b and 5 can run in parallel. PR 3 follows
PR 2, and 6a, 6b and 6c follow PR 5. The start date is set once PRs 3 and 4b are live.

## Decided

1. **Storage.** One Bid-owned table, three timestamps per person, no other personal data
   (decision 1).
2. **Writes.** Sign-ins go by a direct internal call that isn't awaited, timed by Bid. Joining is
   written with the account in one transaction (decisions 2 and 3).
3. **One start date** gates every writer and every screen (decision 4).
4. **"Signed in" means LAX issued the token.** Refusals don't count, and activity on ATG isn't
   visible (decision 5).
5. **No backfill** (decision 6).
6. **Overview periods.** London calendar week (from Monday) and month (from the 1st). The counts
   come from the list's own filters (decision 9).
7. **Roles.** The Clients roles see everything here. Sales managers don't see the widget. Export
   access is unchanged (decisions 10 and 11).
8. **Deleted accounts drop out of every count.** A merge folds the row, and records are per
   person (decision 12).
9. **Privacy.** Nothing reaches third parties, and "download my data" includes the record. The
   privacy notice gains the one sentence, worded by the lawyer (decision 13).
10. **No change for clients** in LAX Account, lax.bid or LAX Auctions (decision 13).
11. **Registrations.** Conditional on ATG's answer and not part of this build (see "Not covered
    here").

## Waits on others

1. **Privacy notice wording.** The lawyer words the sentence in decision 13. This blocks PR 8
   only. The start date isn't set until the lawyer has confirmed that the notice covers the record
   from that day.
2. **ATG's answer on registrations.** See "Not covered here". This blocks PR 7 only.

## Not covered here

- **Registrations for a sale: waits on ATG's answer.** LAX has asked ATG whether its API can
  return, per auction, the number of registered bidders without names or contact details. If it
  can, a later design adds a row to the sale's ATG card. If it can't, or only with personal data,
  nothing is built and staff keep using ATG's Toolbox. Nothing is drawn or reserved for it here.
- Who bid on ATG, and on what.
- How people found LAX Auctions (campaigns, referrers). That belongs to marketing attribution and
  its consent rules.
- LAX Shop and lax.art.
