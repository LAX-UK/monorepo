# Clients who came from LAX Auctions

LAX Bid (London Auction Xchange LTD), Bid admin and the LAX Account issuer. Design for review;
nothing here is built yet. No production code changes in this PR.

Drawn screens: [`docs/design/mockups/lax-auctions-joined-via/`](mockups/lax-auctions-joined-via/README.md)
(the Clients list with its filter and column, the client page, and the dashboard count, at 1440
and 375 px, light and dark, plus every state). Names, counts and dates in this document and the
mockups are illustrative: "Mon 11 Jan" stands for the day recording starts, and the screens are
drawn as if it were Fri 26 Feb.

## Summary

LAX Auctions is the auction site at auctions.lax.bid, run on ATG's white-label platform. Since
late November, people sign in there with their LAX account: the site sends them to LAX Account,
which signs them in and hands ATG a short-lived token. A person without a LAX account creates one
on the way. Today LAX keeps no record of any of this. The sign-in logs a line and stores nothing,
so staff can't tell which clients came from LAX Auctions or who has started using it.

This design records three facts per person, on Bid's side, and shows them to the staff who
already see clients:

1. **Joined via LAX Auctions, and when.** The account was created during a LAX Auctions sign-in.
2. **First signed in to LAX Auctions.** The first time LAX Account signed this person in to LAX
   Auctions, whether the account is new or years old. This is how existing lax.bid clients who
   start bidding there are counted.
3. **Last signed in to LAX Auctions.** The latest such sign-in.

Staff see them in three places:

- **Bid admin › Clients.** A "LAX Auctions" filter, a "LAX Auctions" column and a team view,
  "Joined via LAX Auctions".
- **The client's page.** A "LAX Auctions" card in the account context rail. When the account was
  created there, the header's Joined line also says "via LAX Auctions".
- **The Bid admin dashboard.** A small "LAX Auctions" card with two counts, each for this week and
  this month. One counts accounts that joined via LAX Auctions. The other counts existing accounts
  that signed in there for the first time.

The rules underneath:

- **Bid owns the record.** It lives in one small table in Bid's database, next to the client list
  it filters. Identity stores nothing new beyond one lifecycle event per account created there.
- **Sign-in never waits for it, and never fails because of it.** The record is written after the
  token is signed. A failed write is logged and the person carries on to LAX Auctions.
- **No backfill.** No trustworthy source exists for earlier sign-ins, so every screen says when
  recording started, and an empty value reads "not recorded", never "no".
- **First-party and operational only.** Nothing goes to Zoho CRM, marketing attribution, analytics
  tools or ATG. No cookie, tag or tracker is added.

A placeholder for "registered for this sale" on a sale's ATG card is only drawn as a question.
ATG's API, as LAX uses it, offers no registrations read. Nothing is built until ATG says it can
give a count without personal data.

## Where things stand today (from the code)

| Area | Today | Files |
|---|---|---|
| LAX Auctions sign-in | `WhiteLabelSignInService.authorise` reads the issuer session, checks the subject (`usable`, email confirmed, usable for the platform), applies the two-step policy, asks Bid for the bidder's details, then signs the platform's JWT (`sub` = the confirmed email) and redirects with step `token_issued`. Suspended, staff, details-required, unverified and deleting accounts never get a token. The route logs the step and subject id. Nothing is stored. Mounted only while `ATG_SSO_ENABLED` is on. | `apps/auth/src/services/white-label-sign-in/white-label-sign-in.service.ts`, `apps/auth/src/routes/white-label-sign-in.routes.ts`, `apps/auth/src/container/mount-white-label-sign-in.ts` |
| Bid's part of the sign-in | `/auctions-sign-in` on lax.bid signs the person in to Bid, asks for a missing name or mobile, or explains a refusal, then hands back to the issuer. With no issuer session it sends the person to a fresh issuer sign-in, `next` pointing back to itself. | `apps/web/src/app/(task)/auctions-sign-in/page.tsx`, `apps/web/src/lib/auth/auctions-sign-in.ts` |
| Bid tells the issuer who the bidder is | The issuer asks Bid over the internal identity boundary with machine credentials (`GET` bidder profile). It is a read; it records nothing. | `apps/auth/src/infrastructure/http-auctions-bidder-reader.ts`, `apps/api/src/routes/internal-identity-auctions-bidder-profile.routes.ts` |
| Why a person is at the hosted pages | `hosted_context=auctions` rides on Bid's authorize request when `next` is the LAX Auctions sign-in page. The hosted login and sign-up pages honour it only for the Bid client's own resumable request, and it survives the switch from "Sign in" to "Create account". It changes wording only and grants nothing. | `apps/web/src/lib/bff/auth-entry-intent.server.ts`, `packages/identity-contracts/src/hosted-context.ts`, `packages/auth/src/hosted-auth/flow-context.ts`, `packages/auth/src/hosted-auth/pages/sign-up.ts` |
| Recording a fact at account creation | The hosted pages add `legalAcceptance: { product }` to the email sign-up body and to Google or Apple `additionalData`. The issuer's adapter writes the record in the same transaction as the user row. Every account is created through that one `user` insert (magic link has sign-up off; passkeys add to an existing user). | `packages/auth/src/auth-hooks/legal-acceptance.ts`, `packages/auth/src/hosted-auth/browser/legal-acceptance.ts`, `apps/auth/src/infrastructure/user-legal-acceptance-adapter.ts` |
| Identity to Bid | Identity writes lifecycle events (`user.registered`, `user.identity_merged`, `user.identity_deleted` and others) to `identity_lifecycle_outbox`. The worker relays them into `domain_events`. Bid projectors build `bid_user_profile` and `bid_identity_directory` from them. Products never read Identity tables. | `packages/identity-db/src/schema/outbox.ts`, `apps/worker/src/repositories/drizzle-identity-outbox-relay.repository.ts`, `apps/worker/src/projectors/bid-profile-provisioning.ts`, `apps/worker/src/projectors/bid-identity-directory.ts`, `docs/architecture/09-lax-identity-boundary.md` |
| Sign-up source | No field records where an account was created. The closest are `bid_user_profile.signup_persona` (individual or organisation, shown as "Signed up as") and `subject_legal_acceptance.product` (whose documents the sign-up page linked: `bid` for lax.bid and LAX Auctions alike). | `packages/db/src/schema/bid-user-profile.ts`, `packages/identity-db/src/schema/legal-acceptance.ts` |
| ATG data | The worker reads auctions, lots and sale results. Results carry ATG's own winning bidder id, a GUID that maps to no LAX account; bidder names are removed before storage. `GetWinners` is deliberately not used. No registrations read exists. | `apps/worker/src/integrations/atg/atg-gateway.ts`, `apps/worker/src/integrations/atg/gap-http-adapter.ts`, `docs/integrations/atg.md` |
| Clients list | `/admin/clients` reads `GET /admin/users`. The SQL runs over `bid_identity_directory` joined to `bid_user_profile`. Columns: Client, Account, Identity, Signed up as, Two-step (hidden by default), Joined. Views All, Active, Suspended, plus three team views. The filter sheet has radio sections (Identity, Email, Signed up as) and a Joined date range. | `apps/web/src/components/admin/people/clients-staff-list.tsx`, `apps/web/src/lib/admin/people/clients-staff-list.vm.ts`, `packages/persistence/src/repositories/admin-user-list-sql.ts` |
| Who sees clients | The page and the API need `client.read` or `platform.admin.full`: Administrator and Client services. | `packages/types/src/admin-access.ts` (`USERS_DIRECTORY_ACCESS`), `packages/types/src/role-policy/staff-capability-matrix.ts` |
| Clients export | Columns from `id` to `updated_at`, dates as ISO strings, built from the same filters as the list. | `packages/exports/src/providers/clients.provider.ts`, `packages/exports/src/providers/map-export-clients-filters.ts` |
| Client page | Header meta shows Email and Joined (`StaffDate` with time). An "Account context" rail lists the person's accounts. Tabs: Overview, Won lots, Bids, Payments. | `apps/web/src/components/admin/people-detail-shell.tsx`, `apps/web/src/components/admin/admin-client-detail-tabs.tsx` |
| Dashboard | Widgets (`greeting`, `kpi-band`, `my-queue`, `saleroom-live`, `onsite-radar`, `activity`), each with a capability requirement. The KPI band is per role profile, with a rolling 7, 30 or 90 day period. Client services shares the "Service & fulfilment" profile with Fulfilment, which has no `client.read`. | `apps/web/src/lib/admin/dashboard-access.ts`, `apps/web/src/lib/admin/dashboard-profile-registry.ts`, `apps/web/src/lib/admin/admin-kpi-period.ts` |
| Erasure, merge, download my data | Bid's anonymisation policy lists every personal-data table with its treatment. `user.identity_merged` folds a retired subject into the surviving one. Bid's "download my data" has a bidder profile category. | `apps/worker/src/anonymisation/bid-personal-data-policy.ts`, `apps/worker/src/projectors/bid-identity-directory.ts`, `apps/api/src/subject-export/categories/bidder-profile.category.ts` |
| Privacy notice | Section 4 says sales on auctions.lax.bid run on ATG's platform, and that signing in there with a LAX account passes ATG the person's name, email, phone and country. "Technical and usage information" already lists session data and security logs. | `apps/web/src/app/(marketing)/privacy/page.tsx` |

## Decisions at a glance

| # | Decision | Recommended | Alternatives |
|---|---|---|---|
| 1 | Where the record lives | A Bid-owned table, `lax_auctions_use`, in Bid's database, one row per person, keyed by Identity subject id. It holds three timestamps and nothing else. | A: columns on `bid_user_profile` (a hot row shared by every profile write, and the row may not exist yet when the joined event arrives). B: an Identity table (Bid's list, filters, counts and export run in Bid's database and can't read Identity tables). |
| 2 | Recording a sign-in | After the token is signed, the issuer tells Bid "this subject signed in to LAX Auctions at T". It uses one internal call over the same machine-credential boundary it already uses for the bidder read. The redirect never waits for the call. The call has a 2-second timeout. A failure is logged with a cause code and the person carries on. Bid keeps the earliest time as first and the latest as last, so retries and late arrivals are harmless. | A: an Identity outbox event per sign-in (durable, but a row in `domain_events` for every sign-in builds a sign-in history that nobody needs, and every consumer has to skip it). B: an outbox event for the first sign-in, then at most one a day for "last" (two mechanisms for one fact). C: await the call before redirecting (sign-in slows or fails when Bid blips). |
| 3 | Recording "joined via LAX Auctions" | When the hosted sign-up or Google/Apple sign-in carries the trusted `hosted_context=auctions`, the page adds a marker next to `legalAcceptance`. The issuer then writes one Identity lifecycle event, `user.lax_auctions_joined`, once per account, after the user row commits. A failed write is logged and never undoes the sign-up. The worker relays it, and Bid's projector sets the joined time to the account's creation time. | A: write it in the same transaction as the user row, like the legal record (reliable, but a failure would block sign-up). B: a field on `user.registered` (that payload is parsed strictly and feeds the CRM sync, so every consumer changes for one optional fact). C: infer it from "first LAX Auctions sign-in within N minutes of creation" (miscounts people who join on lax.bid and go to LAX Auctions the same day). |
| 4 | What "signed in to LAX Auctions" means | LAX Account issued the LAX Auctions token. That covers new and existing accounts. Refused sign-ins never count: suspended, staff, unconfirmed email, details still missing, account being deleted, service unavailable. Whether ATG then accepted the token, and anything the person does on ATG (registering, bidding), is not visible to LAX. | Count every attempt that reached the issuer (would count refusals and bots). |
| 5 | Backfill | None. Logs are not a record. ATG's winning bidder id is ATG's own and maps to no LAX account. The legal record's product is `bid` for lax.bid and LAX Auctions alike. Every surface says "Recorded from {date}", and an empty value reads "not recorded". | Seed "first signed in" from log lines that happen to survive (incomplete, and an incomplete history read as complete is worse than none). |
| 6 | Clients list | A "LAX Auctions" radio section in Filter. A "LAX Auctions" column, shown from `lg` up, sortable by first sign-in. One team view, "Joined via LAX Auctions". On phones the fact goes on the stacked row's meta line. | A: a badge in the Client cell (crowds the name, and it is not a status). B: a tab (tabs are account standing). |
| 7 | Client page | A "LAX Auctions" card in the Account context rail with the three facts, full date and time. The header's Joined line adds "via LAX Auctions" when that is true. | A: a row in the Overview profile panel (buried under the summary). B: header only (no room for first and last sign-in). |
| 8 | Dashboard | A small "LAX Auctions" card, a new widget `lax-auctions` that staff can hide like the others. It shows two counts (joined via LAX Auctions; existing accounts' first sign-in), each for this week and this month, London calendar (weeks start Monday 00:00, months on the 1st). Every number opens the filtered Clients list. | A: a tile in the KPI band (the band follows the rolling 7/30/90 day control and the role profile, so its numbers would not be "this week"). B: rolling 7 and 30 days (doesn't match "this week / this month"). |
| 9 | Who sees it | Everyone who can open Clients (`client.read` or `platform.admin.full`: Administrator and Client services). The dashboard card is gated on the same requirement, not on the role profile, so Fulfilment doesn't get it. | Show the dashboard card to every staff role (shows counts about clients to roles that can't open the list). |
| 10 | Export | Three columns appended at the end: `lax_auctions_joined_at`, `lax_auctions_first_signed_in_at`, `lax_auctions_last_signed_in_at` (ISO, as the other date columns). The new filter applies to the export too (TBL-17). Who may export clients doesn't change. | A separate "LAX Auctions" export (a second file for one fact staff want beside the rest). |
| 11 | Deleted, merged, organisations | Erasure deletes the row. A merge folds the retired account into the surviving one (earliest first, latest last). "Joined via" follows whichever of the two accounts was created first. Records are per person, never per organisation. | Keep anonymous rows after erasure for the counts (adds a retention question for no staff need). |
| 12 | Privacy | First-party, operational record: no third parties, no cookies or tags, not used to pick people for marketing. "Download my data" includes it. The privacy notice wording goes to the lawyer (see "Needs the owner"). | Gate it behind cookie consent (it isn't a cookie or browser tracking, and consent would make the record unreliable for client service). |
| 13 | Naming | Staff copy says "LAX Auctions". The ATG state design keeps "ATG" for staff because it names where a sale is run. This feature names the site whose sign-in LAX runs, which is also what the client saw. | "ATG white-label" (not what the client saw or what support hears). |
| 14 | "Registered for this sale" | A question to ATG, not built. If ATG can return a count per auction with no personal data, the ATG card on the sale page gains one row, "Registered on LAX Auctions". | Read registrations with names (personal data LAX does not need, the same reason `GetWinners` is not used). |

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
  CONSTRAINT "lax_auctions_use_sign_in_order"
    CHECK ("first_signed_in_at" IS NULL OR "last_signed_in_at" >= "first_signed_in_at")
);
CREATE INDEX "lax_auctions_use_joined_idx" ON "lax_auctions_use" ("joined_at")
  WHERE "joined_at" IS NOT NULL;
CREATE INDEX "lax_auctions_use_first_signed_in_idx" ON "lax_auctions_use" ("first_signed_in_at")
  WHERE "first_signed_in_at" IS NOT NULL;
```

- **Why Bid.** LAX Auctions is a Bid product: the bidder details on its token come from Bid, and
  the facts are read only by Bid admin. The list filter, counts, sort and export are SQL over
  `bid_identity_directory` and `bid_user_profile`, and this table joins them on the subject id.
  Identity keeps owning accounts and sessions; it only reports two facts across the boundary it
  already uses.
- **No personal data beyond the subject id and three times.** No email, IP address, device, ATG
  id or token.
- **No foreign key.** The joined event can arrive before Bid has provisioned the profile, and a
  merge must read the retired row before it goes. Deletion is explicit (decision 11) and listed in
  the anonymisation policy.
- **Grants.** The API role inserts and updates (the internal sign-in route). The worker role
  inserts, updates and deletes (the projector and the anonymisation). The migration contract test
  probes both, in the pattern of the existing migration contract tests.
- **Retention.** Kept while the account exists. Deleted with it.
- **The rule, in one place.** A pure function in `@auction/domain` folds facts into a row:
  - first sign-in = the earliest seen;
  - last sign-in = the latest seen;
  - joined is set once and never moves;
  - a time more than five minutes in the future is refused.

  The SQL upsert mirrors it with `least` and `greatest`, and a parity test keeps the two in step.

## Decision 2. Recording a sign-in

```
authorise(...)                                   apps/auth
  ... checks pass, bidder ready
  jwt = signer.sign(claims)
  recorder.signedIn(subjectId, now)   ── not awaited ──►  POST /internal/identity/lax-auctions/sign-ins
  return redirect(platformSignInUrl)                          { subjectId, signedInAt }
                                                              apps/api: upsert lax_auctions_use
```

- **Port.** `LaxAuctionsSignInRecorder` in `white-label-sign-in.ports.ts`, next to the bidder
  reader. The service calls it only on `token_issued`. The HTTP adapter reuses the identity
  machine client (`identity-machine-http.ts`), with a POST beside the existing GET, a 2-second
  timeout and no retry.
- **Never blocking.** The service starts the call and returns the redirect. The promise is
  caught, so a rejection can't surface as an unhandled error. The route logs
  `white_label_sign_in_record_failed` with a cause code (`timeout`, `network`, `rejected`,
  `invalid_response`) and the subject id, never the email or token. A counter feeds the existing
  auth metrics so a run of failures is visible.
- **Bid's route.** It sits under `/internal/identity`, behind the same machine-credential check as
  the bidder read. The body is validated with a schema in `@auction/identity-contracts`. The route
  upserts with the fold rule and answers `204`. It answers `204` too when the subject has no Bid
  profile (staff and unknown subjects are not clients), and records nothing. It is idempotent:
  the same body twice changes nothing.
- **What a lost write costs.** One sign-in isn't recorded. The person's next sign-in sets "last".
  "First" is late only if the very first sign-in was the lost one.
- **Volume.** One small upsert per issued token. The authorise route is already rate-limited.

## Decision 3. Recording "joined via LAX Auctions"

- **Hosted pages.** When `view.flow.context === "auctions"` (already trusted only for the Bid
  client's resumable request), the login and sign-up pages render `data-sign-up-via="lax_auctions"`
  on their root. The browser script adds `signUpVia: "lax_auctions"` to the email sign-up body and
  to the social sign-in `additionalData`, next to `legalAcceptance`. Any other value is ignored.
- **Issuer.** The issuer reads the marker the way `signUpLegalAcceptance` reads its field: the
  sign-up body for `/sign-up/email`, the OAuth state for Google and Apple. Once the user row has
  committed, it publishes `user.lax_auctions_joined { subjectId, joinedAt }`, with `joinedAt` the
  user row's `createdAt`. A unique partial index on the outbox (as for `user.registered`) makes it
  once per account. A failed publish is logged as `lax_auctions_joined_record_failed` and the
  sign-up goes on.
- **Relay and projector.** The relay adds the type to its idempotent set. A new projector,
  `lax_auctions_use`, with its own cursor, handles `user.lax_auctions_joined`,
  `user.identity_merged` and `user.identity_deleted`. It sets `joined_at` only when it is empty.
- **Where new event types must be listed.** The publisher's switch, the relay's idempotent set,
  `domain-event-labels.ts` ("Joined via LAX Auctions") and `integration-payload-mask.ts`. It is
  deliberately left out of the Zoho CRM allowlist (`zoho-crm-allowlist-rules.ts`) and the CRM
  event mappers, and a test proves it never reaches them.
- **A hint, not an audit record.** The marker comes from the browser's request, like the legal
  acceptance product. It is right for counting where clients come from, and it is not evidence of
  anything.
- **The reconciliation job** republishes a missing `user.registered`; it does not invent a joined
  event. An account whose joined event was lost still shows its first sign-in.

## Scenarios

| Scenario | What is recorded | What staff see |
|---|---|---|
| New person on LAX Auctions, creates an account with email, confirms it, adds their mobile, reaches ATG | joined (account creation time), first and last sign-in (token time) | Column "Joined via · Thu 14 Jan". Card: joined, first and last sign-in. Header "Joined … · via LAX Auctions". |
| Same, with Google or Apple | Same; the marker rides in the OAuth state | Same |
| Creates the account on LAX Auctions but never finishes (email not confirmed, details abandoned) | joined only | Column "Joined via · Thu 14 Jan" with "Sign-in not finished" under it. Counted in "Joined via"; not in any first-sign-in count until a token is issued. |
| Joined via LAX Auctions, later uses lax.bid, LAX Account or LAX Shop | No change; lax.bid sign-ins are not LAX Auctions sign-ins | Unchanged |
| Existing lax.bid client signs in to LAX Auctions for the first time | first and last sign-in | Column "First used · Tue 9 Feb". Counted in "Existing accounts, first sign-in". |
| Existing client already signed in on LAX Account in that browser | Same as above (no new sign-in screen, still a token) | Same |
| On LAX Auctions, switches to an existing account on the sign-in page ("Use another account") | Nothing at creation; first and last sign-in for the account used | As an existing account |
| Signs up on lax.bid itself (no LAX Auctions context), later goes to LAX Auctions | first and last sign-in only | "First used …" |
| Sign-in refused: suspended, staff, email not confirmed, account being deleted, service unavailable | Nothing | Nothing changes |
| The issuer can't reach Bid for the record (timeout, Bid restarting) | That sign-in only is lost; logged with a cause code | The next sign-in updates "last" |
| The joined event can't be written | Nothing at creation; first sign-in still recorded | "First used …" instead of "Joined via" |
| Two LAX accounts merged | Retired account's times folded into the survivor; "joined" follows the older account | One row on the survivor |
| Account deleted (erasure) | Row deleted | Gone from the list; counts for past weeks drop by one |
| Deletion requested but not done | Kept; new sign-ins are refused, so nothing new | The list's existing "Deletion requested" badge |
| Person changes their email | Same subject, same row. ATG keys its bidder by email, so ATG may see a new bidder; LAX's record doesn't change | Unchanged |
| Two people, one email | Not possible: Identity emails are unique | — |
| Member of an organisation | Recorded for the person, whoever they act as on lax.bid; LAX Auctions bids as the person | Shown on the person, not the organisation |
| Signs in to LAX Auctions with an ATG or the-saleroom account, or through ATG's own sign-in if that is ever switched back on | Nothing: LAX never sees it | Nothing |
| Signs in to LAX Auctions twice within a minute (two tabs) | One upsert each; first unchanged, last moves | Unchanged except "last" |
| Clocks around the change to BST | Stored in UTC; shown in London time with BST or GMT; week and month edges computed in London time | "Sun 28 Mar, 00:30 GMT", then "Sun 28 Mar, 02:30 BST" |

## Decision 4–5. What the numbers mean, and when they start

Shown wherever the numbers are (filter sheet, column tooltip, card footnote, dashboard card):
"Recorded from Mon 11 Jan. Sign-ins before then aren't known." The date is the day the sign-in
recorder first ran on the site; it is a setting the API returns, so it is never typed into the
UI. An empty value is "Not recorded", not "Never". The filter option for people with no record
is named "No sign-in recorded".

## Decision 6. Clients list

- **Filter sheet**, new radio section "LAX Auctions" after "Signed up as":
  - Any (default)
  - Joined via LAX Auctions (`laxAuctions=joined`)
  - Existing accounts that started using it (`laxAuctions=started`: first sign-in, not joined
    there)
  - Signed in to LAX Auctions (`laxAuctions=signed_in`: any account with a first sign-in)
  - No sign-in recorded (`laxAuctions=none`)

  Under the options: "Recorded from Mon 11 Jan. Sign-ins before then aren't known."
  A date range section, "First signed in to LAX Auctions" (`laxFirstFrom`, `laxFirstTo`), sits
  under the existing Joined range. The dashboard's "existing accounts" numbers link through it.
  The "joined" numbers link through the existing Joined range, because joining via LAX Auctions
  is the account's creation.
- **Chips.** "LAX Auctions: joined via", "LAX Auctions: started using it", "LAX Auctions: signed
  in", "LAX Auctions: none recorded", "First LAX Auctions sign-in: 22 Feb – 28 Feb".
- **Column** "LAX Auctions", 168 px, `hideBelow: "lg"`, sortable (first sign-in, newest first,
  empty last), after "Two-step" and before "Joined":
  - Joined there and signed in: "Joined via · Thu 14 Jan".
  - Joined there, no token yet: "Joined via · Thu 14 Jan", second line muted "Sign-in not
    finished".
  - Existing account: "First used · Tue 9 Feb".
  - Nothing: a muted "—", with the tooltip "Not recorded. Recorded from Mon 11 Jan."
  - The cell's tooltip and `<time datetime>` carry the full London time (TBL-13).
- **Team view** "Joined via LAX Auctions" (`laxAuctions=joined`), with the existing three.
- **Phones.** The stacked row's meta line reads "Joined via LAX Auctions · Thu 14 Jan" or "First
  used LAX Auctions · Tue 9 Feb". The meta line is left out when there is no record.
- **Display.** The column can be hidden like any other; the choice is remembered (TBL-12).
- **API.** `GET /admin/users` gains `laxAuctions`, `laxFirstFrom` and `laxFirstTo`, and the
  `lax_first_desc` sort. Rows gain `laxAuctionsJoinedAt`, `laxAuctionsFirstSignedInAt` and
  `laxAuctionsLastSignedInAt`. A `LEFT JOIN lax_auctions_use` on the subject id is the only change
  to the list query; it costs one primary-key lookup per row.

## Decision 7. The client's page

- **Header.** Joined: "Thu 14 Jan, 04:49 GMT · via LAX Auctions" when joined there; unchanged
  otherwise.
- **Rail card "LAX Auctions"**, under the accounts in "Account context":
  - Joined via LAX Auctions: "Thu 14 Jan, 04:49 GMT" (only when true).
  - First signed in: "Thu 14 Jan, 04:53 GMT", or "Not yet" with "They haven't finished signing
    in to LAX Auctions." when joined but no token.
  - Last signed in: "Wed 24 Feb, 19:12 GMT".
  - Footnote: "Sign-ins through LAX Account. Recorded from Mon 11 Jan."
  - No record: "No LAX Auctions sign-in recorded." and the same footnote.
- **Phones.** The rail stacks under the tab content as it does today.
- **Audit log.** The joined event is a domain event, so it appears in the audit log with the
  label "Joined via LAX Auctions" instead of its raw type. Sign-ins don't appear, because they are
  not events (decision 2).

## Decision 8. Dashboard card

```
LAX Auctions                                         Open in Clients →
                                     This week     This month
Joined via LAX Auctions                    6             23
Existing accounts, first sign-in           9             31
Weeks start Monday, London time. Recorded from Mon 11 Jan.
```

- **Counts.**
  - Joined: `joined_at` in the period.
  - Existing accounts, first sign-in: `first_signed_in_at` in the period and `joined_at` empty,
    so nobody is counted twice.
  - The period runs from Monday 00:00 (week) or the 1st 00:00 (month), London time, to now.
- **Links.**
  - Each number opens Clients filtered the same way: `laxAuctions=joined` with the Joined range,
    or `laxAuctions=started` with the first sign-in range.
  - "Open in Clients" opens the "Joined via LAX Auctions" team view.
- **States.**
  - Loading: the kit skeleton.
  - Error: "Couldn't load" with "—" in each cell, and the rest of the dashboard unaffected.
  - Zero: a muted 0.
  - Before recording starts: "Nothing recorded yet. Sign-ins are recorded from Mon 11 Jan."
- **Hiding.** The card can be hidden in Customise like other widgets.
- **API.** `GET /admin/clients/lax-auctions-summary` returns the four counts and the recorded-from
  date. It uses the same capability as the list, and two indexed range counts. The London edges
  come from `@auction/datetime`, so they are right across BST changes.

## Decision 9–10. Roles and export

| | Clients list, filter, column | Client page card | Dashboard card |
|---|---|---|---|
| Administrator | Yes | Yes | Yes |
| Client services | Yes | Yes | Yes |
| Every other role (Sales manager, Saleroom clerk, Cataloguer, Specialist, Finance, Fulfilment, Compliance, Read-only) | No (can't open Clients today) | No | No |

- **Export.** Three columns appended after `updated_at`, empty when not recorded. The new filters
  pass through `exportClientsFiltersSchema` and `mapExportClientsFilters`, so the CSV matches the
  list's count. Who may export clients is unchanged; the columns go to whoever exports the list
  today.

## Decision 11. Deleted accounts, merges and organisations

- **Erasure.** On `user.identity_deleted` the projector deletes the row, and
  `bid-personal-data-policy.ts` lists `lax_auctions_use` with treatment `delete`, so the policy's
  contract test covers it. Counts are live, so a deleted person drops out of past weeks too. That
  is the right trade for a client-service number.
- **Merge.** On `user.identity_merged`, the retired row folds into the surviving one:
  - first sign-in = the earlier of the two;
  - last sign-in = the later of the two;
  - joined follows whichever account was created first. The projector compares the two
    `bid_user_profile.created_at` values: the profile is provisioned from `user.registered` with
    the account's creation time (or when Bid first saw the person, if that came first), and a
    retired account's profile is kept. When either profile is
    missing, the surviving account keeps its own joined time, or takes the retired one's if it has
    none.

  The retired row is deleted. A retired account can't get a new token, so nothing writes to it
  later.
- **Organisations.** LAX Auctions bids as the person, and the token carries the person's email.
  Records are per person. The organisation's page doesn't change. Its members can be found
  through the Clients filter.
- **Staff.** Refused at LAX Auctions, so never recorded.

## Decision 12. Privacy, and what this is not

- **Purpose.** Client service and understanding how many clients LAX Auctions brings in. It is not
  marketing targeting, and it is not sent anywhere.
- **No third parties.**
  - No new event reaches Zoho CRM or Campaigns.
  - The record is not added to `marketing_attribution`.
  - Nothing is sent to ATG beyond what the sign-in already sends.
  - No cookie, pixel or analytics tag is added to any site.
- **Download my data.** Bid's bidder profile category gains "LAX Auctions": joined via (date),
  first and last sign-in.
- **The privacy notice.** The lawyer decides whether the current wording covers this ("session
  data", "security logs" and the LAX Auctions paragraph in section 4). A possible sentence for
  section 4, if they want one: "We also record when your account was created through
  auctions.lax.bid, and when you first and last signed in there with your LAX account, to support
  you and to understand how our sites are used." This design does not decide it.

## Decision 14. "Registered for this sale" (question to ATG, not built)

- **What LAX reads from ATG today.** Auctions, lots and results; nothing about registrations.
- **The question for ATG.** Is there an endpoint that returns, per auction, the number of
  registered (and approved) bidders, without names or contact details? Is it for White Label
  registrations only, or the-saleroom as well?
- **If yes.** The sale page's ATG card (from the ATG state design) gains one row, "Registered on
  LAX Auctions: 48 (as of Wed 24 Feb, 19:00 GMT)". The poll stores the count beside the auction
  read. Drawn in the mockups as a marked placeholder.
- **If no, or only with personal data.** Nothing is built, and staff keep using ATG's Toolbox.

## Tests

- **Domain (unit).** The fold rule:
  - first keeps the earliest, last the latest, in any order;
  - joined never moves;
  - future times are refused;
  - the merge fold, including "joined follows the older account";
  - London week and month edges either side of the BST changes in March and October.
- **Persistence (integration, CI database).**
  - The upsert matches the domain rule (parity test).
  - Concurrent upserts for one subject keep the right first and last.
  - List filter values, sort with empty last, and the summary counts at the period edges.
  - The migration contract test: columns, checks, indexes, API and worker grants.
- **Auth.**
  - The service calls the recorder only on `token_issued`.
  - A recorder that throws, rejects or hangs never changes the redirect or delays it.
  - Logs carry the cause code and subject id, never the email or token.
  - The marker is read from the email sign-up body and the OAuth state.
  - Any marker value other than `lax_auctions` is ignored. (Whether the marker is offered at all
    is decided when the page is rendered, which the hosted page tests cover.)
  - The joined event is written once per account, and a failed write doesn't fail the sign-up.
- **Hosted pages.** `data-sign-up-via` is rendered only with `context === "auctions"`. The marker
  survives the switch from login to sign-up and the Google and Apple round trip.
- **API.**
  - The internal route: machine credentials required, schema validated, idempotent, `204` for an
    unknown or staff subject.
  - The list filters, the summary, and the export columns and filters.
  - Role tests: Client services yes, Fulfilment no, for the list and the summary.
- **Worker.**
  - The projector handles joined, merge and delete.
  - Replaying an event changes nothing.
  - The anonymisation policy's contract test includes the table.
  - The event is excluded from the CRM and Zoho mappers.
  - The relay's idempotent set includes it.
- **Download my data.** The category shows the three facts, and nothing when there is no record.
- **UI.** The list, filter sheet, client page and dashboard card in every state, at 1440 and 375,
  light and dark, axe clean, matched against the drawn screens.
- **End to end on test.** Two journeys, from a private-test LAX Auctions link with sign-in on:
  1. Create an account from the link. Joined is set; first sign-in is set once details are done.
     Each value shows in the list, the card and the dashboard.
  2. Sign in with an existing account. First sign-in is set and it counts as "existing".

  Where the test site has no LAX Auctions sign-in, a seed fixture gives three made-up clients:
  one joined there, one existing that started, and one joined but not finished.

## PR plan

Small PRs. "IR" means the PR gets an independent review before merge.

| PR | Scope | After | IR |
|---|---|---|---|
| 1 | Bid storage: migration with rollback and contract test, the fold rule in `@auction/domain`, repository upsert with parity test, anonymisation policy entry, download-my-data line. No visible change. | – | Yes (personal data, migration) |
| 2 | Bid internal route `POST /internal/identity/lax-auctions/sign-ins` and its contract in `@auction/identity-contracts`. | 1 | Yes (security boundary) |
| 3 | Issuer: the sign-in recorder port, HTTP adapter (machine POST, 2-second timeout), not awaited, cause-coded logs and counter. Off unless the route in PR 2 is deployed (the recorder treats `404` as "not available" and logs once). | 2 | Yes (sign-in path) |
| 4 | Joined: hosted page marker (email and Google/Apple), the issuer's `user.lax_auctions_joined` event, outbox index, relay set, the `lax_auctions_use` projector (joined, merge, delete), labels and mask, CRM exclusion test. | 1 | Yes (sign-up path) |
| 5 | Bid API: list filters, sort and fields; the summary endpoint; export columns and filters. | 1 | Yes (new staff read of personal data) |
| 6 | Bid admin: Clients filter section, column, chips and team view; client page header and rail card; dashboard `lax-auctions` widget; seed fixture; screenshots against the mockups. | 5 | – |
| 7 | **Waits on ATG:** registrations count on the sale's ATG card. | ATG's answer, and the ATG state design's card | – |
| 8 | **Waits on the lawyer:** privacy notice wording, if any. | Lawyer | – |

PRs 2 and 4 can run in parallel after PR 1. PR 5 can start after PR 1 too. PR 3 follows PR 2,
and PR 6 follows PR 5. Recording starts when PR 3 and PR 4 are live, and that day becomes the
"Recorded from" setting.

## Decided

Each is decided as follows unless the owner says otherwise.

1. **Storage.** One Bid-owned table, three timestamps per person, no other personal data
   (decision 1).
2. **Writes never block sign-in or sign-up.** Sign-ins go by a direct internal call that isn't
   awaited. Joining goes by one Identity lifecycle event per account (decisions 2 and 3).
3. **"Signed in" means LAX issued the token.** Refusals don't count. Activity on ATG isn't visible
   (decision 4).
4. **No backfill.** "Recorded from" is shown everywhere (decision 5).
5. **Dashboard periods.** London calendar week (from Monday) and month (from the 1st) (decision 8).
6. **Roles.** The Clients roles see everything here. The export gains three columns, with its
   access unchanged (decisions 9 and 10).
7. **Erasure deletes the row. A merge folds it.** Records are per person (decision 11).
8. **Nothing reaches third parties.** "Download my data" includes the record (decision 12).

## Needs the owner

1. **Privacy notice wording.** Decides: the lawyer, with the owner.
   - Options: (a) current wording covers it; (b) add the sentence in decision 12; (c) other
     wording.
   - Recommendation: (b). It is plain, and it names the site.
   - Blocked until then: PR 8 only. Recording can start before, if the lawyer agrees the current
     notice covers it.
2. **Registrations from ATG.** Decides: ATG (Seller Support), then the owner.
   - Question: can ATG's API return a registered-bidder count per auction, with no personal data?
   - Recommendation: build PR 7 only if the answer is yes.
   - Blocked until then: PR 7.
3. **Counts after an account is deleted.** Decides: the owner.
   - Options: (a) the person drops out of every count (recommended); (b) keep anonymous monthly
     totals frozen at month end.
   - Recommendation: (a). It is simpler, and it keeps nothing about a deleted person.
   - Blocked until then: nothing (built as (a)).
4. **Wider visibility.** Decides: the owner.
   - Question: should Sales managers see the dashboard counts (they can't open Clients today)?
   - Recommendation: no, for now. The counts follow the Clients roles.
   - Blocked until then: nothing.

## Not covered here

- Who registered or bid on ATG, and for which sale (decision 14 covers only a possible count).
- Attribution of how people found LAX Auctions (campaigns, referrers). That belongs to marketing
  attribution and its consent rules.
- LAX Shop and lax.art.
