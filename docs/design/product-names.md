# Product names in text: lax bid, lax shop, lax art, lax account (design proposal)

Status: proposal for approval. Nothing here is built yet.

Audited on `origin/main` at `7d96a0474` on 10 December 2026. The full line-by-line list is in [product-names-inventory.md](product-names-inventory.md) (Appendix A).

## In short

Every product of the LAX family is named the same way in text, in lower case, with no colour:

> **lax bid, lax shop, lax art, lax account.**

Today the family is written four different ways:

- **Capitalised names:** "LAX Bid", "LAX Shop" and "LAX Account" in sentences, titles and emails.
- **Domain-style names:** "lax.bid" and "lax.art" in the family bar, product doors, footers and staff tools.
- **Coloured names:** LAX Account and the hosted sign-in colour each name in its product's accent (navy, aubergine, ink).
- **Mixed forms:** "LAX.bid" appears once in a staff message.

This proposal replaces all of them with one rule, one source of truth in `@auction/branding`, one shared change that removes the colour, a copy sweep per app, and a lint guard so the old forms cannot come back.

Where a product name is a real destination the person may want, it is a plain underlined link to that product (PN13). Examples are the Account page descriptions and the product line on each Money card. A product name never breaks across lines, in text or in a link (CSS only). Names in headings, buttons, the family bar, legal text, emails and staff tools are never links.

## What stays exactly as it is

- **Logos and lockups.**
  - The lax.art logo is never changed.
  - The Bid, Shop and Account lockups keep their own colours, including Bid's navy ".BID" and Account's teal ".ID".
  - Lockup images, the SVG marks and their artwork are untouched.
- **Registered company names**, exactly as registered: "London Auction Xchange LTD" and "London Art Exchange Ltd", including in footers, invoices and legal pages.
- **Real addresses:**
  - web addresses in links (`href`);
  - email addresses (`support@lax.bid`, `hello@lax.art`);
  - host names in configuration;
  - addresses a person has to type or recognise (see E1).
- **Reference codes and identifiers**, such as "LAX-INV-000124", `lax.bid.workspace.*` storage keys, OIDC client ids and social handles.
- **The colour rule for interfaces:** one accent per product for controls, focus and the logo. Only the colouring of product names in text goes.

## 1. The rule

> In text, a LAX product is named **lax bid**, **lax shop**, **lax art** or **lax account**.
>
> - **Always lower case,** including at the start of a sentence, in headings, buttons, tab titles, email subjects and accessible names.
> - **Never in a domain style.** Do not write "lax.bid", "lax.art", "shop.lax.art" or "account.lax.bid" as a product's name. A domain is written only where a real address is meant (E1).
> - **Plain text.** Write it in the surrounding text's colour and weight, with no product accent and no extra weight.
> - **Logos, lockups and registered company names never change.**

Examples:

| Before | After |
| --- | --- |
| Sign in to LAX Account | Sign in to lax account |
| One account for all of LAX. Sign in once to manage your details, security and works across **LAX Bid** (navy), **LAX Shop** (aubergine) and **lax.art**. | One account for all of lax. Sign in once to manage your details, security and works across lax bid, lax shop and lax art. |
| Family bar: lax.art · LAX Shop · lax.bid · LAX Account | Family bar: lax art · lax shop · lax bid · lax account |
| Payments, payouts and refunds across LAX Bid, LAX Shop and lax.art. | Payments, payouts and refunds across lax bid, lax shop and lax art. |
| View on lax.bid (Bid admin, sale row action) | View on lax bid |
| Your LAX Shop refund (email subject) | Your lax shop refund |
| Basket · LAX Shop (browser tab) | Basket · lax shop |

The examples apply decision Q4's default ("LAX" on its own also becomes "lax"). If the owner chooses otherwise there, "all of LAX" stays as it is.

The rule covers full product names. Short names that Account sets directly with `ProductName`, such as "Bid" or "Shop" on their own, are question Q10.

## 2. Inventory

### How it was counted

A script walked `apps/`, `packages/`, `scripts/` and `docs/`, skipping `node_modules`, build output and `public/`. It looked for two kinds of name:

- **Domain style:** `lax.bid`, `lax.art`, `shop.lax.art`, `account.lax.bid`, and any sub-domain of them.
- **Capitalised:** `LAX Bid`, `LAX Shop`, `LAX Art`, `LAX Account`.

Each hit was then classified:

- **change, domain-name:** a domain written as a product name, for example `label: "lax.art"` or "View on lax.bid".
- **change, case:** a capitalised product name, for example "Sign in to LAX Account".
- **keep, address:** a real URL or host (preceded by `//`, followed by `/`, or a sub-domain such as `auth.lax.bid`), or an email address.
- **keep, identifier:** a storage key, a host allow-list or a social handle (`instagram.com/lax.bid`).
- **related:** "LAX Admin", "LAX Auctions" or "LAX Shop Admin" (question Q2).
- **comment:** a code comment. It is not user-facing, but is swept with the files it sits in so comments do not describe the old rule.

Surfaces are bucketed by path first. Lines with a `title:`, `template:` or `siteName` go to titles and metadata, and log lines, thrown errors and CSS go to server and logs. The buckets are a guide for planning PRs, not a contract. The appendix lists every line, so a builder works from the list rather than from the bucket.

### Counts

The counts are occurrences: a line that names three products counts three.

| Surface | Domain-name → change | Capitalised → lower case | Addresses (stay) | Identifiers (stay) | Related names (Q2) | Comments | Files to change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. Family bar, header, footer, product doors | 8 | 25 | 2 | 0 | 2 | 72 | 21 |
| 2. Running copy (client apps, shared UI) | 79 | 252 | 83 | 3 | 158 | 542 | 155 |
| 3. Page titles and metadata | 31 | 60 | 8 | 1 | 8 | 17 | 67 |
| 4. Emails | 12 | 124 | 0 | 0 | 2 | 29 | 59 |
| 5. Legal, entity and privacy text | 13 | 111 | 10 | 1 | 4 | 62 | 11 |
| 6. Staff tools (Bid admin, LAX Admin, register contracts) | 228 | 122 | 14 | 0 | 182 | 303 | 125 |
| 7. Hosted sign-in (`apps/auth`, `packages/auth/src/hosted-auth`) | 3 | 23 | 13 | 0 | 24 | 124 | 6 |
| 8. Tests and e2e | 749 | 896 | 1,964 | 7 | 339 | 93 | 496 |
| 9. Server messages, scripts, logs, config | 56 | 51 | 241 | 3 | 269 | 550 | 62 |
| 10. Docs (`docs/`) | 649 | 537 | 507 | 8 | 558 | 110 | 88 |
| **Total** | **1,828** | **2,201** | **2,842** | **23** | **1,546** | **1,902** | |

In product code (surfaces 1–7 and 9), **1,198 occurrences on 1,085 lines in 485 files** change:

| Current form | Occurrences |
| --- | ---: |
| lax.art | 385 |
| LAX Bid | 346 |
| LAX Account | 236 |
| LAX Shop | 185 |
| lax.bid | 45 |
| LAX Art | 1 |

Of these, 12 lines are accessible names (`aria-label`, `alt`, `*_ALT`). Many more accessible names change at run time through the constants.

Tests: 1,645 occurrences on 1,509 lines in 496 test files name a product the old way. They are updated with the copy they test. About 180 of those test files assert strings that come from the shared table: family bar, doors, footers, tab titles and e2e role names such as `name: "lax.art"`. They change in PR 1. The 1,964 test occurrences of hosts or seed emails (`https://test.lax.bid`, `collector@lax.bid`) stay.

Bare "LAX" (question Q4): about 670 non-test lines in 345 files carry "LAX" on its own in a string. Examples are "One account for all of LAX", "Your LAX products", "Sell with LAX" and "LAX staff". Some of these are reference codes ("LAX-INV-…") and venue names that stay. They are not in the appendix; PR 9 produces that list if the owner chooses Q4 option A.

### Where the names come from today (the central pieces)

| Piece | File | What it holds | Used by |
| --- | --- | --- | --- |
| `LAX_PRODUCT_NAMES` | `packages/branding/src/product-names.ts` | `bid: "LAX Bid"`, `shop: "LAX Shop"`, `art: "lax.art"`, `account: "LAX Account"` | 23 non-test files: product directory, legal operator sentence, email logo alt and sender name, tab titles (`page-metadata.ts`), footers |
| `LAX_FAMILY_NAMES` | `packages/branding/src/family-names.ts` | a second table: `bid: "lax.bid"`, `art: "lax.art"`, `shop: "LAX Shop"`, `account: "LAX Account"` | the family bar (`lax-ecosystem/family-links.ts`) and the product doors (`marketing-ui/product-door-brands.ts`) |
| `ProductName`, `ProductText`, `withProductNames` | `apps/account/src/components/product-name.tsx` | wraps each name in `text-product-{bid,shop,art,account}` with medium weight | 31 call sites in 20 Account components |
| `--color-product-*` tokens | `apps/account/src/app/globals.css` (light and dark) | navy, aubergine, ink, teal for names | only `ProductName` |
| `productName()` + `.product-name--*` | `packages/auth/src/hosted-auth/chrome.ts`, `styles.ts` | the hosted sign-in's own coloured name span | "to continue to …", "to bid at …", the "One account for all of LAX" panel |
| `HOSTED_COPY.products`, `oneAccountProducts` | `packages/auth/src/hosted-auth/copy.ts` | a copy of the names (the issuer may not import branding) | every hosted page |
| `DEVICE_PRODUCTS` | `apps/auth/src/services/device-product-names.ts` | names for signed-in devices | Account › Security › Signed-in devices |
| Identity and accounting mirrors | `packages/identity-contracts/src/subject-export.ts`, `account-device-products.ts`, `clients.ts`; `packages/accounting-domain` | copies kept because these packages cannot import branding | data export, device list, invoices |
| `lint:legal-names` | `scripts/check-legal-names.mjs` | refuses "LAX Art" (`RETIRED_PRODUCT_NAME`, case-sensitive, so "lax art" passes) and its message tells authors to write "lax.art" | CI, `ci.yml` line 135 |
| `lint:brand-name` | `scripts/check-brand-name.mjs` | forbids the all-caps wordmark spelling ("LAX" + "." + "BID") in copy | CI |

### Representative examples per surface

The appendix has every line.

**1. Family bar, header, footer and product doors**

- `packages/branding/src/family-names.ts:11-14`: `art: "lax.art"`, `bid: "lax.bid"`. This one table drives the family bar in all four client products and in the Account bar ("lax.art · LAX Shop · lax.bid | LAX Account").
- `packages/marketing-ui/src/product-doors/product-door-brands.ts:50-68`: door names from `LAX_FAMILY_NAMES`.
- `packages/lax-ecosystem/src/product-directory.ts:61`: the footer's "LAX products" column, from `LAX_PRODUCT_NAMES` ("lax.art", "LAX Shop").
- `apps/web/src/components/layout/site-footer.tsx:36`: `aria-label="LAX Bid home"`.
- `apps/art/src/components/header/art-header.client.tsx:139`: `aria-label="lax.art home"`. This is the logo link's name; the logo itself stays.
- `apps/art/src/lib/product-doors/art-product-doors.vm.ts:31`: "Visit LAX Shop".

**2. Running copy**

- `apps/account/src/app/account/portfolio/money/page.tsx:38`: "Payments, payouts and refunds across LAX Bid, LAX Shop and lax.art." (coloured by `ProductText`).
- `apps/account/src/app/account/profile/page.tsx:49`: "The name, email, phone number and addresses you use across LAX Bid, LAX Shop and lax.art."
- `apps/account/src/server/domain/account-sessions.vm.ts:114`: "That device will be signed out of LAX Account, LAX Bid, LAX Shop and lax.art."
- `apps/account/src/components/selling/selling-application.tsx:79`: "Apply on lax.art".
- `packages/marketing-ui/src/marketing-account-entry.tsx:62`: "One LAX Account for lax.art, LAX Shop and LAX Bid".
- `apps/art/src/app/session-expired/page.tsx:25`: "Your lax.art session timed out for your security."
- `packages/shop-portal/src/vm/payout-account.vm.ts:25`: "This is separate from any LAX.bid payout account." This is the only mixed-case form.

**3. Page titles and metadata**

- `packages/branding/src/page-metadata.ts:20`: the tab-title suffix for every product, from `LAX_PRODUCT_NAMES`.
- `apps/art/src/lib/seo/seo-metadata.ts:3`: `BRAND_SUFFIX = " | lax.art"`. Art also uses its own " | " separator, not the shared " · " (see E4).
- `apps/art/src/app/layout.tsx:33`: `title: "lax.art"`.
- `apps/web/src/app/(client)/layout.tsx:53`: `template: "%s · LAX Bid"`.
- `apps/account/src/app/layout.tsx:12-14`: `title: "LAX Account"` and the description "One LAX Account for LAX Bid, LAX Shop and lax.art."
- `apps/art/src/lib/seo/art-structured-data.ts`, `apps/shop/src/lib/seo/artwork-structured-data.ts`: schema.org `name`.

**4. Emails**

- `packages/branding/src/email-subjects.ts:5`: "Your LAX Account password was changed".
- `packages/email/src/alert-emails.ts:14`: "Confirm your LAX Bid sale alerts".
- `packages/email/src/components/SecurityNotice.tsx:70`: "from your LAX Account security page."
- `packages/email/src/templates/bid-enquiry-received.tsx:64`: footer "You are receiving this because you sent an enquiry on lax.bid."
- `packages/email/src/template-labels.ts:133`: staff label "lax.art enquiry alert (staff)".
- Sender display name: `apps/worker/src/alerts/sender-from.ts:15` builds "LAX Bid <address>" from `LAX_PRODUCT_NAMES`. It follows the central change.

**5. Legal, entity and privacy text**

- `apps/web/src/app/(marketing)/terms/page.tsx:45`: "1. Role of LAX Bid".
- `apps/web/src/lib/legal/conditions-of-business-part-c.ts:24`: "All property submitted to LAX Bid is subject to review."
- `packages/branding/src/legal-entity.ts:115`: `legalOperatorSentence`, for example "LAX Bid is operated by London Auction Xchange LTD." The product part changes; the company stays.
- `packages/identity-contracts/src/subject-export.ts:281, 614, 671, 782`: data-export descriptions ("LAX Shop and lax.art").
- `apps/web/src/app/(marketing)/privacy/page.tsx:371-377`: "auctions.lax.bid". This is a real address and stays (E1).

**6. Staff tools**

- `packages/artwork-register-contracts/src/where-it-is.ts:37-58`: "Draft on lax.art", "On lax.art", "In LAX Bid". These are also the values LAX writes into the Zoho `LAX_Listing` field (E8).
- `packages/artwork-register-contracts/src/lock-messages.ts:74`: "This artwork is live on lax.art. Take it off lax.art first…"
- `apps/web/src/components/admin/sales/sale-row-actions.ts:45`: "View on lax.bid".
- `apps/web/src/components/admin/sale-detail/tabs/atg-tab.tsx:181`: "Published on lax.bid".
- `packages/types/src/atg.ts:499-544`: ATG platform labels "lax.bid".
- `packages/domain/src/staff-state-words.ts:36`: runs-on label `lax: "lax.bid"`.
- `apps/shop-admin/src/components/from-zoho/offer-on-lax-art-dialog.client.tsx`: 12 lines ("Offer on lax.art").

**7. Hosted sign-in**

- `packages/auth/src/hosted-auth/copy.ts:10-19, 58-65`: `accountName: "LAX Account"`, the titles "Sign in to LAX Account" and "Create your LAX Account", `oneAccountProducts`, and `products.art: "lax.art"`.
- `packages/auth/src/hosted-auth/chrome.ts:65-133`: `productName()` colours the name in "to continue to …" and in the one-account panel.
- `packages/auth/src/hosted-auth/styles.ts:710-725` and `43-45, 99-101`: `.product-name--*` colours and the `--color-product-*` values.
- `packages/auth/src/hosted-auth/social-errors.ts:8`: "There's already a LAX Account for this email."

**8. Tests and e2e that assert strings**

- `apps/account/src/components/product-name.test.tsx:9-31`: asserts `text-product-bid` and the coloured spans.
- `packages/auth/src/hosted-auth/chrome.test.ts:26`: `'<span class="product-name product-name--bid">LAX Bid</span>'`.
- `packages/auth/src/hosted-auth-html.test.ts:538-540`: `--color-product-bid` values.
- `packages/branding/tests/family-names.test.ts:7`: the family order with "lax.art", "LAX Shop", "lax.bid".
- `scripts/check-legal-names.test.mjs`: asserts that "LAX Art" is refused.

**9. Server messages, scripts, logs, config**

- `apps/shop-api/src/application/admin/reopen-art-listing.service.ts:39`: "There is no lax.art record for this artwork yet…". API error text that staff read; it moves with the staff tools sweep.
- `apps/shop-api/src/create-shop-api-scheduler.ts:156`: log message "lax.art catalogue refresh failed…". Logs are optional (PN10).
- `apps/art/package.json:5`: `"description": "lax.art gallery storefront"`. Internal, optional.

## 3. Edge cases

Each edge case has a recommendation. They become decisions PN1–PN12 below.

**E1. Real addresses.**
- The default: link text uses the product name and the `href` keeps the URL. For example "Visit lax shop" links to `https://shop.lax.art`.
- A raw address is shown only where a person needs to type or recognise it:
  - email addresses (`support@lax.bid`);
  - legal text naming a site that is not a LAX product, such as "Sales held on auctions.lax.bid and the-saleroom" (privacy and terms pages). This stays because it names a web address operated by ATG.
  - staff placeholders and URL prefixes, such as `https://auctions.lax.bid/auctions/…` and the prefix `lax.art/artworks/` in front of a slug field. These stay: they show the address being built.
  - QR and "copy link" values.
- Security emails today do not tell people which address to type (no "only enter your password on account.lax.bid" line exists). If one is added later, it shows the sign-in address in full, as an address, not as a product name.
- Case by case, from the inventory:
  - "View on lax.bid" (Bid admin) becomes "View on lax bid". The button opens the public lot; the name is enough.
  - The email footer "…you sent an enquiry on lax.bid" becomes "lax bid".
  - "Bidding happens on LAX Auctions (auctions.lax.bid)" stays an address in brackets: staff need to recognise the white-label site.

**E2. Legal entity text** stays exactly as registered:
- "London Auction Xchange LTD" and "London Art Exchange Ltd";
- the operator sentence keeps the company and lowers only the product: "lax bid is operated by London Auction Xchange LTD.";
- "© 2026 London Auction Xchange LTD. All rights reserved." is unchanged.
- The hosted sign-in's copyright line "© 2026 LAX." is bare "LAX" and follows Q4.

**E3. Logos and lockups stay.**
- The lax.art logo, the Bid, Shop and Account lockups, the email header lockups, the product marks under "One account for all of LAX", and the favicons are unchanged, with their own colours.
- Only the text alternatives change: `alt="lax bid"`, `aria-label="lax art home"`.

**E4. Page titles and SEO.**
- Tab titles end with the lower-case name: "Basket · lax shop", "Lot 12 · lax bid", "Exhibitions · lax art".
- The Open Graph `site_name` and the schema.org `WebSite`/`Organization` `name` become "lax bid", "lax shop" and "lax art".
- `alternateName` gets the old forms ("LAX Bid", "lax.bid"), so search engines and people who search the old way still match. Search is not case-sensitive, so ranking is not affected by case.
- Art's own " | " separator moves to the shared " · " in the same PR. That is a small separate decision (PN9): today Art is the only product off the shared pattern.

**E5. "lax.art" inside lax.art itself** becomes "lax art" in every text: the session-expired page, the artists index, "Apply on lax art" and so on. The logo stays.

**E6. The family bar** "lax.art · LAX Shop · lax.bid | LAX Account" becomes "lax art · lax shop · lax bid | lax account", in every product.
- The current product keeps today's semibold and underline (that is the current-page cue, not a product colour).
- Below `lg`, the phone menus list the same names.

**E7. Accessible names** follow the visible text:
- `aria-label="lax bid home"`, `alt="lax account"`, "lax bid shortcuts".
- WCAG 2.5.3 (label in name) is kept, because the visible and spoken names match.
- Pronunciation is question Q3.

**E8. Values written to Zoho.**
- LAX writes "Where it is" values into the Zoho CRM picklist `LAX_Listing`, for example "On lax.art" and "In a LAX Bid sale — live now".
- Changing the strings in code without first renaming the picklist options in Zoho would make writes fail or add stray values.
- Recommendation: a separate PR (PR 8) that renames the options in Zoho first (renaming an option keeps the records that hold it) and then changes the code. It is behind the Zoho write mode, so it can be dry-run on the sandbox.

**E9. A name at the start of a sentence or heading** stays lower case, as with other lower-case brands: "lax bid sends you an email when…", "lax shop orders".
- Writers may reorder a sentence when that reads better, but never capitalise the name.
- The sentence-case rule is otherwise unchanged.
- 47 non-test files have first-letter capitalisers (`charAt(0).toUpperCase()`, `capitalize`). Most capitalise enum words, but any that receives a string starting with a product name would print "Lax bid". Each copy PR checks the helpers on its paths, and the guard refuses "Lax bid" in source strings.

**E10. Plain colour.**
- `ProductName` keeps its job of marking a product name in the markup (`data-product`), so styling or analytics can still find it, but it adds no colour and no weight.
- The navy, aubergine and teal name tokens are removed.

**E11. Other names built on "LAX"** (Q2): "LAX Admin", "LAX Shop Admin", "LAX Auctions". Default: the same rule, "lax admin", "lax shop admin", "lax auctions".

**E12. "LAX" on its own** (Q4): "One account for all of LAX", "Your LAX products", "Sell with LAX", "LAX staff". Default: "lax", one consistent answer. Reference codes ("LAX-INV-…") and code identifiers stay.

**E13. Emails.**
- Subjects, preheaders, bodies, footers, logo alt text and the sender display name ("lax bid <no-reply@…>") all follow the rule.
- The default sender `EMAIL_FROM = "LAX <no-reply@mail.lax.bid>"` is an environment value. It changes in config, not in this sweep (Q7).

**E14. Stored copies and outside copies.**
- No user data stores these names. Data-export text, device names and email copy are generated when used, so no data migration is needed.
- The SQL comment in migration `0308` is history and stays.
- The OIDC client `displayName` values in `identity-contracts/src/clients.ts` ("LAX Bid Web") are identifiers. The hosted sign-in matches on them (`hosted-auth/brand.ts:65`), so they stay.
- **Web app manifest:** the name and short_name come from the table, so a home-screen install becomes "lax bid". Browsers update installed apps when the manifest changes.
- **Card statement suffix:** "LAX SHOP" (`shop-api` Stripe checkout) is a card-network descriptor, upper case by convention, and is not product copy. It stays (Q11).
- **Shop invoice PDF:** the "Author" fallback "LAX Shop" follows the rule.
- **Zoho:** see E8.

## 4. Decisions

Each decision has a recommended option. The alternatives are listed so the owner can choose differently.

**PN1. One source of truth for product names.** Recommended:
- `LAX_PRODUCT_NAMES` in `@auction/branding` holds the four lower-case names.
- `LAX_FAMILY_NAMES` is removed, and the family bar and product doors read `LAX_PRODUCT_NAMES` too.
- Alternatives:
  - (b) Keep two tables with the same values. Rejected: they drifted once already.
  - (c) Move names into `@auction/lax-ecosystem`. Rejected: branding is already the package every product and email imports.

**PN2. How the colour goes.** Recommended:
- `ProductName` stays as a semantic wrapper (`<span data-product="bid">`) with no class.
- `ProductText` and `withProductNames` keep their signatures and stop colouring, so the 31 call sites need no edit in PR 1.
- The hosted `productName()` drops `.product-name--*`.
- The `--color-product-{bid,shop,art,account}` name tokens go from Account's CSS and the hosted styles. Lockup colours are separate assets and are untouched.
- Alternatives:
  - (b) Delete `ProductName`/`ProductText` and inline the plain strings everywhere. This is a bigger diff for no visible gain; it can follow later.
  - (c) Keep the colour only in Account. Rejected: the owner decided plain.

**PN3. Weight.** Recommended: fully plain. The name takes the surrounding weight.
- The old medium weight existed so colour was not the only cue. Without colour there is nothing to back up, and a medium name in a sentence reads as a link.
- Alternative: (b) keep medium weight. Not recommended.

**PN4. Lower case everywhere, including sentence starts and headings (E9).** Recommended.
- Alternative: (b) capitalise at the start of a sentence ("Lax bid sends…"). Rejected: it creates a fifth form.

**PN5. Real addresses (E1).** Recommended as written in E1: link text is the product name, the `href` keeps the URL, and raw addresses appear only where people type or recognise them.

**PN6. Family bar and product doors:** "lax art · lax shop · lax bid | lax account" (E6). Recommended.

**PN7. Mirrors that cannot import branding:**
- `HOSTED_COPY` (the issuer);
- `@auction/identity-contracts` (subject export, device products, client names);
- `apps/auth` `DEVICE_PRODUCTS`;
- `@auction/accounting-domain`.

Recommended: keep each mirror, change its values, and add or extend a drift test that compares it with `LAX_PRODUCT_NAMES`. This follows the pattern `legal-documents.ts` already uses.

**PN8. The guard.** Recommended: extend `scripts/ci/verify-client-copy.mjs`'s TypeScript-AST scanner into a product-name rule. It reads JSX text and string or template literals only, and skips imports, keys, types, comments and tests. Its roots are every app and package that renders copy (the `LEGAL_NAME_ROOTS` list plus `packages/auth/src/hosted-auth`). It refuses:
- a domain-style product name that is not part of an address. The pattern `(?<![\w@./-])(shop\.|account\.)?lax\.(bid|art)(?![\w/-])` lets URLs, hosts and emails through.
- any product name that is not exactly lower case. The case-insensitive match `\blax (bid|shop|art|account|admin|auctions)\b` must equal its lower-case form, so "LAX Bid", "Lax bid" and "LAX bid" are all refused.

The details:
- **Attribute allowlist:** `href`, `src`, `action`, `placeholder`, and any string that parses as a URL.
- **Exceptions:** an exceptions table with a reason for each, like `CLIENT_COPY_EXCEPTIONS`.
- **Same PR:** `check-legal-names.mjs` keeps its company-name rules. Its "LAX Art" rule moves into the new guard, because its message ("write lax.art") is now wrong.
- **Brand-name lint:** `check-brand-name.mjs` keeps its all-caps wordmark rule.
- **Alternative:** (b) a regex-only line scanner such as `check-legal-names.mjs`. It is simpler but cannot tell `href` from text, so it would need far more exceptions.

**PN9. Titles and SEO (E4).** Recommended:
- lower-case tab titles and `site_name`;
- `alternateName` carries the old forms;
- Art moves to the shared " · " separator.

Alternative: (b) keep Art's " | ". This is a separate, cosmetic call. `ci:seo-migration` tests the import of old thelax.art pages and does not assert LAX titles, so it is unaffected. Art's own title tests change in PR 5.

**PN10. Logs, package descriptions and code comments.** Recommended: sweep comments in files a PR already touches, and leave log messages and `package.json` descriptions. They are not user-facing and churn alerting searches.
- Alternative: (b) sweep everything in one go.

**PN11. Zoho picklist values (E8).** Recommended: a separate PR. The picklist options are renamed in the Zoho sandbox first and then in production Zoho, and the code follows. Until then, the shared "where it is" labels stay as they are.

**PN12. Docs.** Recommended: update `docs/DESIGN_SYSTEM.md` (the LAX colour rule and LAX top bar sections) and the branding comments in PR 1, so the written rule matches. Older design docs are history and stay.

**PN13. A product name is a link when it is a real destination the person may want.** Recommended:

Link the name:
- **Running copy that names other products:** the first mention of each product in a block. Examples are Account page descriptions ("Payments, payouts and refunds across [lax bid], [lax shop] and [lax art].") and the Account help and privacy pages.
- **Account Money business cards:** the product line under each business. Under "London Auction Xchange LTD" it reads [lax bid]; under "London Art Exchange Ltd" it reads [lax shop] · [lax art]. Each name is its own link.
- **Portfolio:** the product summary line above the holdings ("lax shop 23 · lax bid 7").

Do not link the name:
- a product's own name on its own site, for example "lax bid" on lax bid pages;
- headings, page titles, buttons, tabs, badges, or the top family bar (already navigation; its style stays);
- legal entity text and company names;
- emails, except an explicit "Go to lax bid" action that already exists;
- staff tools copy, which stays data-first;
- a second or later mention of the same product in the same block;
- a row, card or block that already has its own action to that product ("Open in lax bid", "Open lax shop"). Two links to one place in one unit is clutter, so the name stays plain. This covers the Money ledger's product cell and the "Needs you" rows.
- each row of a list or table. A product cell repeated in every row (Portfolio holdings, 26 rows on the seeded collector) would be a column of identical links. The rows already link to the work, and the work detail says where it opens. The summary line above carries the link once.

Destination and behaviour:
- **Destination:** the product's home page at its canonical public URL for the environment, from the same configuration that `account-products.vm.ts` already reads. A product with no configured URL (not offered in that environment, #1992) is plain text, never a dead link.
- **Same tab:** it is the same family and single sign-on applies.
- **No external-link icon.**
- **Accessible name:** the product name. A visually hidden " (opens lax bid)" is added only where the link text alone would be ambiguous in context. None of the places above needs it.

Style:
- **Kept from the kit link:** a 1px underline at the kit's 4px offset, a 2px line on hover, and the kit focus ring (`lax-focus`).
- **Colour:** the current text colour, with no accent (PN2). In the muted product line on Money cards the link is muted too, which keeps 4.5:1.
- **Changed from the kit link:** the link inherits the font size and weight of the sentence and wraps as plain inline text. The kit's `textLinkClass` is 14px, medium weight and `inline-flex`. Inside a 16px description that would change the size of the word and stop it wrapping. So the kit gets a sibling `textLinkInlineClass` with the same underline, hover and focus but no size, weight or display. Also, PN3 removed the medium weight from names, and a medium link would bring it back.
- **Target size:** links inside a sentence are exempt from WCAG 2.5.8. The stand-alone product line on Money cards is about 18px tall. It meets 2.5.8 through its spacing: the nearest other target is more than 24px away, and "lax shop" and "lax art" are about 60px apart centre to centre.

Implementation:
- **`ProductLink`:** one shared component in Account, built on the names table, the product URL configuration and the kit link component with `textLinkInlineClass`.
- **`ProductText` / `withProductNames`:** gain an option, `link: "first"`. With it, the first mention of each product in the text becomes a `ProductLink` and later mentions stay plain. Call sites add one prop.
- **Tests:**
  - the first mention is linked and repeats are not;
  - a product with no URL stays text;
  - the own-site name is not linked;
  - no link renders inside another link or button (a render test walks the tree);
  - the accessible name equals the product name.

Three changes from the rules as proposed, each for a concrete reason:
1. **The sign-in panel "One account for all of lax" stays plain.** The hosted sign-in is a focused task page in the middle of a sign-in flow. Someone who arrived from lax shop and taps "lax bid" leaves an unfinished sign-in and loses where they were going. The panel is a promise about the account, not navigation. It also sits directly above the three product marks. Alternative: link it (shown below as "linked, not recommended").
2. **The Account Home empty state stays plain.** Its description ("Works you buy on lax art, lax shop and lax bid all appear here…") sits directly above three buttons, "Open lax art", "Open lax shop" and "Open lax bid". Linking the names would put six links to three places in one card, the case the row rule above already excludes. Alternative: link it (shown below).
3. **Portfolio links the product once, on the summary line, not in every row or card.** The holdings table repeats the product in every row: 26 rows for the seeded collector, so 26 identical links. Each row already links to its work, and the work detail says where it opens. Group headings that name a product are headings, so they are not linked either (the do-not-link rule for headings).

One further point concerns the Bid footer's "lax products" column. Those names are already links and keep the footer's own link style, like the other footer columns. The inline underline would make one footer column look different from the other six. Only the names change (PN6).

## 5. Code design

```
@auction/branding
  product-names.ts      LAX_PRODUCT_NAMES = { bid: "lax bid", shop: "lax shop", art: "lax art", account: "lax account" }
                        LAX_FAMILY_ORDER (moved here from family-names.ts)
                        productName(product) → string (one lookup; no styling)
                        productHomeUrl is NOT here: URLs stay in each app's config (Account already has them)
  family-names.ts       removed (re-export LAX_FAMILY_ORDER for one release of imports, then delete)
  page-metadata.ts      unchanged code; titles follow the table
  structured-data.ts    unchanged code; callers pass alternateName
  email.ts              unchanged code; alt text follows the table

@auction/lax-ecosystem  family-links.ts and product-directory.ts read LAX_PRODUCT_NAMES
@auction/marketing-ui   product-door-brands.ts reads LAX_PRODUCT_NAMES
apps/account            product-name.tsx: ProductName = <span data-product>, no class; tokens removed from globals.css
                        ProductLink (PN13) + ProductText/withProductNames `link: "first"` option
@auction/ui             textLinkInlineClass: kit underline, hover and focus, inheriting size, weight and colour (PN13)
packages/auth           hosted-auth/copy.ts mirror values; chrome.ts productName() plain; styles.ts .product-name--* and tokens removed
mirrors                 identity-contracts, accounting-domain, apps/auth DEVICE_PRODUCTS: values + drift tests
scripts                 product-name guard (AST); the "LAX Art" rule moves from check-legal-names into it
```

- **Single responsibility:** the names live in one table. Styling is no longer part of naming. The guard is one rule with one exceptions table.
- **Open/closed:** a new product is one new row in `LAX_PRODUCT_NAMES` and `LAX_FAMILY_ORDER`. The bar, doors, footers, titles and emails pick it up.
- **Interface segregation:** client bundles import only `product-names.ts`, not the legal addresses (unchanged).
- **Tests:**
  - `packages/branding/tests` asserts the four names and the family order;
  - drift tests compare every mirror with the table;
  - the guard has its own `node --test` file, like `check-legal-names.test.mjs`;
  - Account and hosted-auth tests assert plain spans and no `--color-product-*`.

## 6. Before and after

All shots were taken on the test environment on 10 December 2026: the hosted sign-in and Bid signed out, LAX Account signed in as the seeded collector persona. The "after" images were made by changing text and CSS in the browser at capture time. They show the copy and the removed colour, not a build. They apply Q4's default, so "LAX" on its own appears as "lax". No email preview was captured. The email changes are listed in section 2 (surface 4).

Note: "One account for all of LAX" is on the hosted sign-in page (`packages/auth`), not on Account Home.

### Hosted sign-in: "One account for all of LAX"

| Before | After |
| --- | --- |
| ![Before, light](assets/product-names/oneaccount-1440-light-before.png) | ![After, light](assets/product-names/oneaccount-1440-light-after.png) |
| ![Before, dark](assets/product-names/oneaccount-1440-dark-before.png) | ![After, dark](assets/product-names/oneaccount-1440-dark-after.png) |

Whole page:
- ![Sign-in before, light 1440](assets/product-names/signin-1440-light-before.png)
- ![Sign-in after, light 1440](assets/product-names/signin-1440-light-after.png)
- ![Sign-in after, dark 375](assets/product-names/signin-375-dark-after.png)

### LAX Account family bar

| Before | After |
| --- | --- |
| ![Before, light](assets/product-names/familybar-1440-light-before.png) | ![After, light](assets/product-names/familybar-1440-light-after.png) |
| ![Before, dark](assets/product-names/familybar-1440-dark-before.png) | ![After, dark](assets/product-names/familybar-1440-dark-after.png) |

### LAX Account Home

The "Needs you" rows, "Works by product", "Your LAX products" and the "Open …" buttons change.

| Before | After |
| --- | --- |
| ![Before, light](assets/product-names/account-home-1440-light-before.png) | ![After, light](assets/product-names/account-home-1440-light-after.png) |
| ![Before, dark](assets/product-names/account-home-1440-dark-before.png) | ![After, dark](assets/product-names/account-home-1440-dark-after.png) |

### LAX Account Money (with PN13 links)

The description links its first mention of each product. Each business card's product line links. The ledger's product cell stays plain because each row already has "Open in lax bid".

| Before | After |
| --- | --- |
| ![Before, light](assets/product-names/money-desc-1440-light-before.png) | ![After, light](assets/product-names/money-desc-1440-light-after.png) |
| ![Before, dark](assets/product-names/money-desc-1440-dark-before.png) | ![After, dark](assets/product-names/money-desc-1440-dark-after.png) |
| ![Before, 375 light](assets/product-names/account-money-375-light-before.png) | ![After, 375 light](assets/product-names/account-money-375-light-after.png) |
| ![Before, 375 dark](assets/product-names/account-money-375-dark-before.png) | ![After, 375 dark](assets/product-names/account-money-375-dark-after.png) |

Link states, mocked in the browser (first: rest, second: focus ring):

![Link states, light](assets/product-names/money-states-1440-light.png)
![Link states, dark](assets/product-names/money-states-1440-dark.png)

### LAX Account Home empty state (PN13: stays plain)

Seeded consignor persona with no works.

| Before | After (recommended, plain) | Linked (not recommended) |
| --- | --- | --- |
| ![Before, light](assets/product-names/home-empty-1440-light-before.png) | ![After, light](assets/product-names/home-empty-1440-light-after.png) | ![Linked, light](assets/product-names/home-empty-1440-light-linked.png) |
| ![Before, dark](assets/product-names/home-empty-1440-dark-before.png) | ![After, dark](assets/product-names/home-empty-1440-dark-after.png) | ![Linked, dark](assets/product-names/home-empty-1440-dark-linked.png) |
| ![Before, 375 light](assets/product-names/home-empty-375-light-before.png) | ![After, 375 light](assets/product-names/home-empty-375-light-after.png) | ![Linked, 375 light](assets/product-names/home-empty-375-light-linked.png) |

### Sign-in panel linked (PN13: not recommended)

| Recommended, plain | Linked, not recommended |
| --- | --- |
| ![Plain, light](assets/product-names/oneaccount-1440-light-after.png) | ![Linked, light](assets/product-names/oneaccount-1440-light-linked.png) |
| ![Plain, dark](assets/product-names/oneaccount-1440-dark-after.png) | ![Linked, dark](assets/product-names/oneaccount-1440-dark-linked.png) |

### Bid header and footer

| Before | After |
| --- | --- |
| ![Header before, light](assets/product-names/bid-header-1440-light-before.png) | ![Header after, light](assets/product-names/bid-header-1440-light-after.png) |
| ![Header before, dark](assets/product-names/bid-header-1440-dark-before.png) | ![Header after, dark](assets/product-names/bid-header-1440-dark-after.png) |
| ![Footer before, light](assets/product-names/bid-footer-1440-light-before.png) | ![Footer after, light](assets/product-names/bid-footer-1440-light-after.png) |
| ![Footer before, dark](assets/product-names/bid-footer-1440-dark-before.png) | ![Footer after, dark](assets/product-names/bid-footer-1440-dark-after.png) |
| ![Footer before, 375 light](assets/product-names/bid-footer-375-light-before.png) | ![Footer after, 375 light](assets/product-names/bid-footer-375-light-after.png) |

## 7. PR plan

The PRs are small and land in this order. Each updates its own tests and is checked on test in light and dark at 1440 and 375.

| # | PR | Scope | Depends on |
| --- | --- | --- | --- |
| 1 | **Shared names, plain colour** | `LAX_PRODUCT_NAMES` lower case; `LAX_FAMILY_NAMES` folded in; `ProductName`/`ProductText` plain; hosted `productName()` plain; `--color-product-*` name tokens removed; mirrors + drift tests; DESIGN_SYSTEM.md rule. The family bar, doors, footers, tab titles, manifest names, email sender names and alt text all change here through the table. This PR also updates about 180 test files that assert those strings. Small in code, medium in tests. **PN13 parts:** `textLinkInlineClass` in the kit, `ProductLink`, the `link: "first"` option and its tests; no call site uses it yet. | release cut (Q6) |
| 2 | Hosted sign-in copy | `HOSTED_COPY` titles, context lines, one-account panel, errors, passkey and two-step copy | 1 |
| 3 | LAX Account copy | 21 components and the `server/domain` view models; page titles; descriptions. **PN13:** turn on `link: "first"` for the page descriptions that name a product and the Money business-card product lines. The Portfolio summary line no longer exists (the "Works by product" chart replaced it), and the Help and Privacy pages name no linkable product outside link rows, so nothing there is linked. | 1, #1992 |
| 4 | LAX Bid client and public copy | marketing pages, client workspace, header/footer labels, accessible names, legal pages (product names only). **PN13:** links only where Bid copy names another product in running text (Shop or Art), never "lax bid" itself. | 1 |
| 5 | LAX Shop and lax art copy | storefront and gallery copy, Art titles and separator, structured data `alternateName`. **PN13:** same rule as PR 4. | 1 |
| 6 | Staff tools copy | Bid admin, LAX Admin, `artwork-register-contracts` labels except the Zoho-written ones, `types/atg.ts`, `staff-state-words.ts`, shop-api staff messages | 1, sale-formats naming PRs |
| 7 | Emails | subjects, bodies, footers, template labels; snapshot tests | 1 |
| 8 | Zoho "where it is" values | rename `LAX_Listing` picklist options in the sandbox, then in production Zoho; change the shared labels; worker fixtures | 6, Zoho rename done |
| 9 | Bare "LAX" (only if Q4 = lax) | the ~670 lines, reviewed by hand; codes and venues excluded | 2–7 |
| 10 | **The guard** | AST product-name rule in CI, with exceptions table and tests | 2–9 merged, so it lands green |

PRs 2–7 can run in parallel after PR 1, limited by the usual one heavy and two light agents. PR 10 can land earlier in warn-only mode if the owner wants the check sooner.

**Release rule:** between PR 1 and the last of PRs 2–7, test shows "lax bid" next to "LAX Bid". No main → release cut is made in the middle of the sweep. Either the whole set (PRs 1–7) is on main, or none of it is in the release.

## 8. Open questions (each with a default)

1. **Q1. "lax art" or keep the gallery's own voice?** The owner chose "lax art" over "lax.art" in text. Default: yes, "lax art" everywhere in text, including inside lax art itself; the logo stays.
2. **Q2. Other names built on LAX** ("LAX Admin", "LAX Shop Admin", "LAX Auctions"). Default: the same rule, "lax admin", "lax shop admin", "lax auctions". "Bid admin" stays as it is (it is not written with LAX), and DI1's sidebar text "Bid admin" is plain ink (the LAX mark beside it is a logo and stays).
3. **Q3. How should "lax" sound to a screen reader?** Lower-case "lax" is read as the word "lax" (rhymes with "tax"); some readers spell upper-case "LAX" as letters. Default: the word "lax", which lower case gives everywhere with no extra markup. Spelling it as letters would need an `aria-label` on every name, which breaks the match between visible and spoken text and is not recommended.
4. **Q4. "LAX" on its own** ("One account for all of LAX", "Your LAX products", "Sell with LAX", "LAX staff", "© 2026 LAX."). Default: (a) "lax" everywhere it names the brand, so products and family read and sound the same. Reference codes such as "LAX-INV-000124" and code identifiers stay. Alternative: (b) keep "LAX" for the company and the family on its own. That avoids reading "lax" as the English adjective, but leaves two forms side by side.
5. **Q5. The ATG white-label name.** After the 8 December decision the public name "LAX Auctions" is mostly retired, but it remains in the sign-in context line and in staff screens. Default: "lax auctions" where it remains, and the address `auctions.lax.bid` where people need to recognise the site.
6. **Q6. Timing.** Default: build after the release is cut (13–14 December), so the release carries no naming change. The sale-formats naming PRs touch the same staff strings and also wait for the cut. PR 6 rebases on them.
7. **Q7. The default sender "LAX <no-reply@mail.lax.bid>"** is configuration (API and worker `EMAIL_FROM`, and the deployed environment). Default: change it to "lax <no-reply@mail.lax.bid>" in the environment when PR 7 ships; products with their own sender already get "lax bid" and the others from the table.
8. **Q8. Zoho picklist.** Renaming `LAX_Listing` options is visible to gallery staff in Zoho. Default: rename in Zoho at the same time as PR 8, and tell the gallery team the new wording ("On lax art", "In a lax bid sale — live now").
9. **Q9. Search engines.** Default: keep the old forms in schema.org `alternateName`, so searches for "LAX Bid" or "lax.art" still find the sites. Nothing else is needed.
10. **Q10. Short names.** Account sometimes names a product by its short name alone ("Bid", "Shop") through `ProductName`. Default: use the full lower-case name ("lax bid") wherever the text names the product, and keep "Bid" or "Shop" only where it is an ordinary word or a section name ("Bid admin", "Bid on auctions").
11. **Q11. Card statement suffix "LAX SHOP".** Default: unchanged. Card networks show descriptors in capitals, and people recognise the charge by it.
12. **Q12. PN13 on the sign-in panel and the Account Home empty state.** Default: plain in both, for the reasons in PN13 (a sign-in in progress; buttons that already open each product). Alternative: link them as first proposed; the "linked" screenshots show it.
13. **Q13. PN13 in Bid and Shop marketing copy** (for example an About page that mentions lax art). Default: link the first mention of another product in running copy, never the site's own name.

## Appendix A

Every line, by surface and file: [product-names-inventory.md](product-names-inventory.md).
