# Accounting split by product (Bid admin and LAX Admin)

Status: proposed, for approval. Replaces the "one Accounting page for both companies" part of
`books-go-live-and-xero-removal.md`; everything else in that plan stands.

## 1. In short

- **Bid admin › Finance › Accounting** shows **London Auction Xchange LTD** only (lax bid).
- **LAX Admin › Finance › Accounting** is new and shows **London Art Exchange Ltd** only (lax shop
  and lax art). Same tabs (Needs a person, Failed, Waiting, Issued today), same states, same staff
  kit, its own LAX Admin permission.
- There is still **one accounting engine**: one Books connection per company, one sender, one
  outbox, all in the shared packages and the worker. Nothing about how documents reach Books
  changes.
- The split is enforced **on the server**, by one entity-access policy, on every accounting read
  and action. A Bid admin session cannot read or act on an Art Exchange document, and a LAX Admin
  session cannot read or act on an Auction Xchange one.
- LAX Admin shows its company's Books connection **read-only** and says where it is managed. There
  is no second connect flow.

## 2. Architecture

**Decision: keep one shared accounting engine. Do not build a second one in shop-api.**

- Accounting is its own bounded context that serves several companies. It already lives in neutral
  packages (`@auction/accounting-domain`, `@auction/finance-runtime`, the accounting repositories in
  `@auction/persistence`) and in the worker's sender. Each product feeds it through a port
  (`IBidAccountingFactsReader`, `IShopAccountingFactsReader`), so a new product is a new adapter,
  not a change to the engine (open/closed, dependency inversion).
- Two engines would mean two OAuth connections, two senders, two copies of the money rules, and
  drift between them.
- Isolation is already per legal entity: a separate Books organisation and token per entity, and
  per-product references (`LAX-BID-…`, `LAX-SHOP-…`, `LAX-ART-…`). What is missing is isolation of
  the **staff views**, which this design adds.

**Each admin keeps its own backend as the delivery layer.** Bid admin talks to `apps/api`; LAX
Admin talks only to `shop-api` (its proxy forwards `/api/admin/*` to `shop-api /admin/v1/*` with a
`lax-shop-api` token, and `apps/api` accepts only its own audience). So LAX Admin cannot call the
`apps/api` Accounting routes today. Rather than teach `apps/api` a second token audience and a
second role model, `shop-api` gets thin Accounting routes that call **the same application
service** from `@auction/finance-runtime`. The engine is shared; only the HTTP adapter differs.

```
 Bid admin (apps/web) ──► apps/api  /finance/accounting* ─┐
                                                          ├─► AccountingAdminService ──► accounting tables
 LAX Admin (shop-admin) ─► shop-api /admin/v1/finance/  ──┘   (finance-runtime)          (one outbox)
                                   accounting*                  │  ILegalEntityAccessPolicy  ▲
                                                                ▼                            │
                                                         Books connection registry   worker sender ──► Zoho Books
                                                         (connect/OAuth: apps/api only)   (per-entity org + token)
```

**The one new piece: `ILegalEntityAccessPolicy`.**

```ts
type LegalEntity = "london_auction_xchange" | "london_art_exchange";
type StaffSurface = "bid_admin" | "lax_admin";

interface ILegalEntityAccessPolicy {
  /** The companies this surface may see. The surface fixes the set; roles never widen it. */
  entitiesFor(surface: StaffSurface): readonly LegalEntity[];
}
```

- The **surface** (which backend authenticated the caller) fixes the company. The **role** only
  decides whether the person may read or act within it. So a Bid administrator, or someone who
  holds both Bid and LAX Admin roles, still sees only Auction Xchange in Bid admin.
- Each host builds the service with its surface (`apps/api` → `bid_admin`, `shop-api` →
  `lax_admin`); the request cannot choose it.
- Enforced in the application service, never in the UI:
  - list: the `organisation` query parameter goes; the entity is set from the policy, and the
    counts, Issued today and last-sent line are scoped with it;
  - document detail, Try again and Release: load the document, compare its legal entity, answer
    **404** on a mismatch (not 403, so another company's ids are not confirmed);
  - Failed jobs Books source in Bid admin: scoped to Auction Xchange;
  - Books connection status: only the surface's company row; orphans only in Bid admin.
- **The one stated exception:** connect, reconnect and disconnect for both companies stay in Bid
  admin (see D4). They are a separate capability (`books_connection.manage`), not part of the
  Accounting view, so the policy stays simple and the exception is visible in one place.

**Routes stay where they are.** `apps/api` is Hono and `shop-api` is Fastify, so one shared route
module is not possible without a framework adapter. The product-neutral part is the application
service plus the policy, which move into `@auction/finance-runtime` (small: today the service is
already there and the route code is thin). Moving the `apps/api` routes to a neutral module is not
worth it on its own and is left out of the plan.

## 3. Today and proposed

### Bid admin › Finance › Accounting, today

```
┌ Accounting ───────────────────────────────────────────────────────────────┐
│ Zoho Books · London Auction Xchange LTD and London Art Exchange Ltd ·      │
│ last sent 10:42                                                            │
│ ┌ Books connection ─────────────────────────────────────────────────────┐ │
│ │ Bid · London Auction Xchange LTD           [Connected]   [Disconnect] │ │
│ │ Shop and Art · London Art Exchange Ltd     [Connected]   [Disconnect] │ │
│ └───────────────────────────────────────────────────────────────────────┘ │
│ [Needs a person 3] [Failed 1] [Waiting 12] [Issued today 40]              │
│ Search by LAX reference [__________]   Company ( Both | Auction Xchange | │
│                                                  Art Exchange )           │
│ Document            Company        State        Problem        Updated    │
│ LAX-BID-INV-…       Auction Xch.   Needs a pers …                          │
│ LAX-SHOP-INV-…      Art Exchange   Failed       …                          │
└────────────────────────────────────────────────────────────────────────────┘
```

### Bid admin › Finance › Accounting, proposed

```
┌ Accounting ────────────────────────────────────────────────────────────────┐
│ Zoho Books · London Auction Xchange LTD · last sent 10:42                  │
│ ┌ Books connection ──────────────────────────────────────────────────────┐ │
│ │ London Auction Xchange LTD                 [Connected]   [Disconnect]  │ │
│ │ Both connections are managed in Finance › Zoho Books →                 │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ (part-funded transfers / unattributed refunds notices, as today)           │
│ [Needs a person 2] [Failed 0] [Waiting 9] [Issued today 31]                │
│ Search by LAX reference [__________]                                       │
│ Document            State          Problem              Updated     ⋯      │
│ LAX-BID-INV-…       Needs a person …                                       │
└────────────────────────────────────────────────────────────────────────────┘
```

No Company control and no Company column.

### LAX Admin › Finance › Accounting, new

```
┌ Finance ─────┐┌ Accounting ───────────────────────────────────────────────┐
│ Payouts      ││ Zoho Books · London Art Exchange Ltd · last sent 10:39    │
│ Disputes     ││ ┌ Books connection ─────────────────────────────────────┐ │
│ Accounting ◀ ││ │ London Art Exchange Ltd              [Connected]      │ │
│              ││ │ Connected 2 Dec · last renewed 09:00                  │ │
│              ││ │ Managed in Bid admin › Finance › Zoho Books.          │ │
│              ││ └───────────────────────────────────────────────────────┘ │
│              ││ [Needs a person 1] [Failed 1] [Waiting 3] [Issued today 9]│
│              ││ Search by LAX reference [__________]                      │
│              ││ Document          State      Problem          Updated  ⋯  │
│              ││ LAX-SHOP-INV-…    Failed     …                            │
│              ││ LAX-ART-INV-…     Needs a person …                        │
└──────────────┘└───────────────────────────────────────────────────────────┘
```

Same list template, tabs, details sheet, Try again and Release dialogs, empty, loading, error,
"Rehearsal only", "Some documents could not be read" and locked-period states as Bid admin. The
part-funded and unattributed-refund notices are Bid-only today (bank transfers belong to Auction
Xchange) and do not appear here.

Connection card states in LAX Admin (read-only, no buttons):

| State | Badge | Line under it |
| --- | --- | --- |
| Connected | Connected (success) | Connected {date} · last renewed {time} |
| Needs reconnecting | Needs reconnecting (danger) | {problem in words}. Ask Bid admin finance staff to reconnect it in Bid admin › Finance › Zoho Books. |
| Not connected | Not connected (neutral) | Documents wait until London Art Exchange Ltd is connected in Bid admin › Finance › Zoho Books. |
| Could not load | none | The Books connection could not be loaded. Try again in a moment. |

## 4. Decisions

**D1. Where LAX Admin's Accounting is served.**
Recommended: **thin routes in `shop-api`** calling the shared application service, with the
surface fixed to `lax_admin`. Needs `@auction/finance-runtime` in `shop-api` and narrow grants for
`shop_app`: read on the accounting document, event and browse tables, the same requeue columns
`api_app` has, and read on the Books connection's non-secret columns only (never token columns).
Alternatives: (b) a second upstream in the LAX Admin proxy to `apps/api` with a token exchange, and
`apps/api` reading LAX Admin roles (crosses two auth models; more risk); (c) `shop-api` calling
`apps/api` service-to-service (an extra hop and a new service credential).

**D2. Server-side scoping.** Recommended: `ILegalEntityAccessPolicy` as in section 2, surface fixes
the company, role decides read or act, mismatch is 404, applied in the application service on
list, detail, Try again, Release, connection status and the Failed jobs source. Tests deny
cross-entity access both ways (section 6). Alternative: a role-only policy (rejected: a Bid
administrator would still see both companies in Bid admin).

**D3. Permissions.**
- Bid admin: unchanged (`finance.read` to see, `finance.platform.write` to Try again or Release).
- LAX Admin: two new capabilities, `accounting.read` and `accounting.write`. `accounting.write`
  implies `accounting.read`. Granted to **Finance** and **Administrator**; Read-only gets
  `accounting.read`. Nav item "Accounting" in the Finance group after Disputes, shown with
  `accounting.read`. Try again and Release ask for a recent sign-in, like other money actions.
- Connection management: new Bid capability `books_connection.manage`, held by the Bid Administrator and Finance roles (today it rides on `finance.platform.write`).
Alternative: reuse `payout.mark_paid` / `audit.read` in LAX Admin (rejected: different jobs).

**D4. Books connection for London Art Exchange.** Recommended: the read-only card in LAX Admin
(section 3); the Bid admin Accounting page shows only its own company's card; connect, reconnect,
disconnect and orphan clean-up for **both** companies move to one **Bid admin › Finance ›
Zoho Books** page gated by `books_connection.manage`. That page is the only place in Bid admin that
names London Art Exchange, and it holds no money data. Alternatives: (b) a connect flow in LAX
Admin (a second OAuth path to keep safe; not wanted now, see Q1); (c) keep both rows on the Bid
Accounting page (the problem this design fixes).

**D5. The Company filter (Both / Auction Xchange / Art Exchange).** Recommended: **removed in both
admins**, with the Company column, and the `organisation` query parameter removed from the API
(the policy sets it). Each admin is single-company. Alternative: keep it hidden behind a flag
(no use once the policy exists).

**D6. Failed jobs and alerts.**
- Bid admin › Failed jobs keeps the "Zoho Books documents" source, scoped to Auction Xchange.
  LAX Admin has no Failed jobs page; its Accounting **Failed** tab is the place for its Books
  failures. Recommended as is; alternative: a Failed jobs page in LAX Admin later.
- Accounting alerts are Sentry messages, not email recipients. Recommended: every accounting alert
  that concerns one document or company carries a `legal_entity` tag (the reconciliation alert
  already names the company), and the Sentry rules route Auction Xchange to the Bid finance
  channel and Art Exchange to the LAX Admin finance channel. Alerts with no company (sender
  missed, Books budget, limiter open) go to both.

**D7. The Xero menu item.** Note only: Bid admin › Finance › Xero is removed by the Books plan.
Nothing here depends on it, and LAX Admin gets no Xero item.

**Other Bid admin screens checked.**

| Screen | Shows Art Exchange or Shop/Art money? | Move? |
| --- | --- | --- |
| Finance › Accounting | Yes: both companies, filter, both connection rows | Yes, this design |
| Failed jobs, source "Zoho Books documents" | Yes: unscoped | Scope to Auction Xchange (D6) |
| Audit log (domain events), its `GET /admin/audit/domain-events` feed and the domain events export | Yes: every Shop and Art event, and their accounting documents and Books connection | Scoped to Auction Xchange and shared platform events, in the query. Each event's company comes from its catalogue namespace; accounting document and Books connection events take their record's company |
| Failed jobs, integrations source, `accounting` consumer | Yes, when a Shop or Art projection dead-letters | Not yet: LAX Admin needs its own view of these first, so nobody loses sight of them |
| Finance overview | No accounting data; Bid payments, payouts, disputes only | No |
| Payments, Payouts, Disputes | Bid money only (Shop has its own Payouts and Disputes in LAX Admin). Disputes assumes each company has its own Stripe account | No |
| Accounting alerts (Sentry) | Mixed, untagged | Route by company (D6) |
| People › Staff (LAX Admin roles) | Grants LAX Admin roles, no money data | No: one Staff screen in Bid admin is the agreed design |

## 5. Risks

- **Wider grants for `shop_app`.** Mitigation: column-level grants, never the token columns; a
  grants probe test like the existing ones.
- **A missed read path leaks the other company.** Mitigation: the policy is applied in the
  service, not the routes; cross-entity tests on every method; the `organisation` parameter is
  removed, so the client cannot ask.
- **Moving the queue UI out of `apps/web`** (it is not in the kit today) could change Bid admin.
  Mitigation: move without restyling; screenshot both admins light, dark, 1440 and 375.
- **Connection management moves page.** Staff used to connecting from Accounting need the link
  (the Bid card keeps a "Finance › Zoho Books" link).

## 6. PR plan

**PR 1: policy and scoped service (shared, `apps/api`).**
- `ILegalEntityAccessPolicy` and the Accounting application service in `@auction/finance-runtime`;
  `apps/api` builds it as `bid_admin`.
- Remove `organisation` from the query schema; scope list, detail, Try again, Release, Books
  status and the Failed jobs Books source.
- Bid admin page: no Company control or column, one connection row, link to Finance › Zoho Books;
  new Finance › Zoho Books page with both companies' connect/disconnect and orphans, behind
  `books_connection.manage`.
- `legal_entity` tag on accounting alerts.
- Accepts when: a Bid admin request for an Art Exchange document id answers 404 on detail, Try
  again and Release; the list never returns Art Exchange rows or counts; Books status returns one
  company row; Failed jobs shows no Art Exchange documents; Bid admin screenshots show no
  "Art Exchange" outside Finance › Zoho Books.

**PR 2: shared queue UI.**
- Move the Accounting list, cells, details sheet and view model from `apps/web` into a shared
  module both admins import (kit `finance` entry point), with no visual change.
- Accepts when: Bid admin screenshots match before and after, all states.

**PR 3: LAX Admin Accounting.**
- `shop-api` routes `GET /admin/v1/finance/accounting`, `POST …/:id/try-again`,
  `POST …/:id/release`, `GET …/books/status`, built as `lax_admin`; step-up for the two actions;
  `shop_app` grants and probe.
- `accounting.read` / `accounting.write` capabilities and role mapping; nav item; page with the
  read-only connection card.
- Accepts when: a LAX Admin request for an Auction Xchange document id answers 404 on detail, Try
  again and Release; the list and status return only London Art Exchange; a role without
  `accounting.read` gets 403 and no nav item; Try again and Release work on test against the fake
  Books; screenshots light, dark, 1440 and 375, every state.

## 7. Open questions (with defaults)

- **Q1.** Should London Art Exchange's connect flow move into LAX Admin later? Default: no; Bid
  admin › Finance › Zoho Books stays the single place.
- **Q2.** Which LAX Admin roles get `accounting.write`? Default: Finance and Administrator.
- **Q3.** Which Sentry channels receive each company's alerts? Default: the existing finance
  channel for both until separate ones exist, tagged by company.
- **Q4.** Does LAX Admin need a Failed jobs page? Default: no; the Accounting Failed tab covers it.
