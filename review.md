Verdict: FIX FIRST

# Review: PR #1665, "one name for creating an account, and Close for close buttons (CSW-111, CSW-74)"

Reviewed head `f13ade73` (merge-base `8b8c310a`). It merges cleanly onto current `origin/main` (`c57ff8ea`). The five commits on main since the merge-base add no new account-creation or close wording.

## Summary

The 22 changed files are correct. They change words and accessible names only, and the screenshots show no restyle. The `styles.ts` change is a CSS comment, and the compiled stylesheet is identical. Unit tests, typecheck, biome and CI all pass, and no e2e spec or test still points at an old string.

The PR says it applies "Create account" everywhere and "Close" to close buttons across the products. A repo-wide sweep found one user-facing miss for each row. Both are on lax.art, and lax.art is one of the apps CSW-111 names:

1. `apps/art/src/components/artist-application/application-status-views.tsx:252`: the "Sign in to apply" state still has a **"Create an account"** link styled as a button, next to "Sign in". This is the same action and the same component type as the enquiry card the PR fixed (CSW-111).
2. `apps/art/src/components/artist-application/application-work-step.client.tsx:295`: an X icon button on a failed upload is named **"Dismiss the message about {file}"** (CSW-74). The fix plan says "Close everywhere", and the PR changed every other customer-facing "Dismiss…" name.

Both are one-line fixes. With them in, this is SHIP.

## Findings

### Blocking

- **B1. lax.art "Create an account" (CSW-111 miss).** `apps/art/src/components/artist-application/application-status-views.tsx:252`. The words are `<ArtStatusStateLink href={registerHref}>Create an account</ArtStatusStateLink>`. Change them to `Create account`. No test or e2e spec names the old string (`git grep "Create an account" pr1665 -- apps/art` finds only this line). The description "Creating an account takes a minute." is prose and can stay.
- **B2. lax.art upload "Dismiss the message about …" (CSW-74 miss).** `apps/art/src/components/artist-application/application-work-step.client.tsx:295`. This is an icon-only X (`MarketingCloseIcon`, `size-11`, so the 44px target is fine). Several uploads can fail at once, so keep the file name in the label and change only the verb: `` aria-label={`Close the message about ${upload.name}`} ``. That matches how Bid already names close buttons with context, for example `welcome-card.tsx:67` "Close the welcome to {org}". If you would rather use a bare "Close" as the PR does elsewhere, the rows become ambiguous, so the contextual form is better here.

### Non-blocking

- **N1. Hosted sign-up heading vs button.** `packages/auth/src/hosted-auth/copy.ts:19`. The `titles.signUp` heading is still "Create your LAX Account", above a "Create account" button. A heading that names the identity is fine, and CSW-111 cites only the button (`copy.ts:42`), so this is consistent enough. Listed for the record.
- **N2. The new hosted test is weak on the sign-up side.** `packages/auth/src/hosted-auth-html.test.ts:600-602`. `expect(signUp).toContain("Create account")` would pass on any page with "Create account" anywhere in it. Asserting the button markup (`data-loading-label="Creating account…"` or the `<button …>Create account` span) would pin it.
- **N3. Negative assertions now check a different string.** `apps/auth/src/container/create-auth-app.test.ts:277`, `mount-hosted-auth-pages.test.ts:311,326`, `hosted-confirm-its-you.better-auth.test.ts:236`. These tests now say "Confirm it's you / staff never offer **Create account**". That is correct: they guard against the sign-up link appearing. The old "Sign up" assertions would now pass vacuously, so updating them was the right call.
- **N4. Email `access-invite` uses lower-case "LAX account".** `packages/email/src/templates/access-invite.tsx:45`: "Create your LAX account with this email address…". The button reads "Create account and accept", which matches CSW-111. The lower-case "account" in the body is a "LAX Account" naming issue (CSW-112 territory), not CSW-111.
- **N5. Shop close controls are under 44px tall (pre-existing, not introduced).** `.shop-notice__dismiss` measures 45.6×29 px after the change (59.3×29 before) at 375px. The basket cancel notice's text button (`text-sm underline`, no padding) is smaller still. The owner rule is ≥44px. This PR only changed the words, so this is a follow-up, not a defect of this PR.
- **N6. Deliberate exclusions, which I agree with:**
  - The phone menu X keeps "Close menu" (`packages/marketing-ui/src/header/marketing-mobile-nav-drawer.tsx:90`, `marketing-phone-menu.tsx:122`), to avoid two buttons named "Close" in one dialog.
  - Header toggles "Open menu" / "Close menu" are left as they are.
  - The signed-in toast's missing close button is left for the overlays group. It is a new element, and adding it would be a visible change.
  - Staff screens are out of scope.

  Because of these, CSW-74 is only partly closed. The PR body says so, so the tracker should keep CSW-74 open for the signed-in toast.
- **N7. Sonner toasts' close button.** `packages/ui/src/lax/toaster.tsx:32` has `closeButton` on, and its accessible name comes from Sonner's default ("Close toast"). That is close enough to "Close". It could be set explicitly later if the copy list must be exact.
- **N8. Pre-existing, outside these rows: a Bid sales-calendar "Register" button links to account creation.** `apps/web/src/components/sections/sales/sales-calendar-grid-card.tsx:24-27` has the label "Register", `ariaLabel` "Register to bid" and `href: "/register"`. `/register` is the "Create account" page (`apps/web/src/app/(task)/register/page.tsx:6`). The button says register-to-bid but leads to account creation. Worth its own ticket.

## Consistency sweep

I swept `apps/*` and `packages/*` on `pr1665`, including `packages/email/src/templates/*` (react-email). The repo has no `.mjml`, `.hbs` or `.txt` email bodies. Searches covered account-creation and close-label variants in strings, JSX text and aria-labels, excluding tests, `dist` and staff/admin unless noted.

### Account creation (CSW-111)

| Product / surface | String | Where | Status |
|---|---|---|---|
| Hosted sign-in, link under form | "Create account" (was "Sign up") | `packages/auth/src/hosted-auth/pages/login.ts:37` | Fixed by PR |
| Hosted sign-up, submit button | "Create account" / "Creating account…" (was "Create LAX Account") | `packages/auth/src/hosted-auth/copy.ts:42-43` | Fixed by PR |
| Hosted sign-up, page heading | "Create your LAX Account" | `copy.ts:19` | Heading, legitimately different (N1) |
| Hosted error page title | "We can't create an account that way" | `packages/auth/src/hosted-auth/error-page.ts:120` | Prose, fine |
| Hosted browser message | "Unable to create your account. Try again later." | `packages/auth/src/hosted-auth/browser/messages.ts:3` | Error prose, fine |
| Bid marketing prompt CTA | "Create account" (was "Sign up") | `apps/web/src/components/marketing/marketing-prompt-dialog.tsx:30` | Fixed by PR |
| Bid "How to buy" step title | "Create account" (was "Register your account") | `apps/web/src/components/marketing/buy-journey-content.tsx:37` | Fixed by PR |
| Bid "How to buy" step body | "Create an account before bidding…" | `buy-journey-content.tsx:41` | Prose, fine |
| Bid /buy page description | "Create an account to register and start bidding…" | `apps/web/src/app/(marketing)/buy/page.tsx:64` | Prose, fine |
| Bid footer, /register title, task header | "Create account" | `footer-account-links.ts:25`, `(task)/register/page.tsx:6`, `task-route-header-title.tsx:9` | Already consistent |
| Bid org invitation accept | "Create account" button; "Sign in or create an account…" description | `(client)/organisations/invitations/accept/[token]/page.tsx:69,87` | Consistent / prose |
| Bid organisations page | "Open an account, answer an invitation or register an organisation." | `(client)/organisations/page.tsx:50` | Description prose, fine |
| Bid sale cards "Register" | "Register" / "Register to bid" | `sales-calendar-grid-card.tsx:24`, `bid-dialog-notice.tsx:42`, `sale-registration.policy.tsx:64`, `needs-you-view.ts:302` | Different action (register to bid). See N8 for the calendar card's href |
| Bid newsletter / saleroom "Join …" | "Join the list…", "Join us at the physical saleroom", "Join {org}" | `home-copy.ts:4`, `sale-type-presentation.ts:105`, `invitation-link.vm.ts:38` | Different actions |
| Bid admin "sign-up link" copy | staff invitation descriptions | `admin/…` | Staff, out of scope |
| LAX Shop footer | "Create account" | `apps/shop/src/lib/shop-footer.vm.ts:30` | Already consistent |
| Shop help-centre seed | "How do I create an account?" | `apps/shop-api/src/infrastructure/seed/help-centre-seed.ts:203` | FAQ question prose, fine |
| lax.art enquiry confirmation | "Create account" (was "Create an account") | `apps/art/src/lib/enquiry/enquiry-confirmation.vm.ts:92` | Fixed by PR |
| lax.art footer, mobile auth, /register title | "Create account" | `art-footer-account-state.ts:44`, `art-mobile-auth-section.tsx:84`, `app/register/page.tsx:6` | Already consistent |
| **lax.art artist application, signed-out state** | **"Create an account"** (button-styled link) | `apps/art/src/components/artist-application/application-status-views.tsx:252` | **Miss (B1)** |
| LAX Account | none found | `apps/account` | n/a |
| Event RSVP | "Create account" | `apps/event/src/rsvp-form.ts:246` | Already consistent |
| Shared marketing-ui account entry | `createAccountLabel = "Create account"` | `packages/marketing-ui/src/marketing-account-entry.tsx:80` | Already consistent |
| Legal privacy notice | "Create an account and administer a direct purchase" | `packages/marketing-ui/src/legal/london-art-exchange/privacy.ts:110` | Legal text, leave |
| Email: access invite | "Create account and accept" button; "Create your LAX account…" body | `packages/email/src/templates/access-invite.tsx:45,48` | Button consistent; body casing is N4 |
| Email: activation / welcome | "Activate account", "Your LAX Account is ready" | `account-activation.tsx`, `welcome.tsx` | Different actions, fine |
| Email: invite | "Accept invitation" | `invite.tsx:34` | Different action |
| Email: sale registration / KYC | "registered to bid", register-for-a-sale CTA | `sale-registration-decision-notice.tsx`, `kyc-approved.tsx` | Different action (register to bid) |

### Close labels (CSW-74)

| Product / surface | String | Where | Status |
|---|---|---|---|
| Bid account toast | "Close" (was "Dismiss") | `apps/web/src/components/layout/account-switcher/account-toast.tsx:84` | Fixed by PR |
| Bid account notice | "Close" (was "Dismiss") | `account-notice.tsx:51` | Fixed by PR |
| Bid email status banner | "Close" (was "Dismiss email status message") | `apps/web/src/components/layout/email-status-banner.tsx:99` | Fixed by PR |
| Bid PWA install prompt | "Close" (was "Dismiss install prompt") | `apps/web/src/components/pwa/pwa-install-prompt.tsx:94` | Fixed by PR |
| Bid marketing query toast | default "Close" (was "Dismiss") | `marketing-query-toast.tsx:26`; no caller overrides `dismissLabel` | Fixed by PR |
| Bid org welcome card | "Close the welcome to {org}" | `apps/web/src/components/organisation-home/welcome-card.tsx:67` | Uses "Close" plus context, fine |
| Bid iOS install sheet | "Got it" | `apps/web/src/components/pwa/ios-install-sheet.tsx:45` | Acknowledgement at the end of instructions. The sheet keeps its own "Close" X. Legitimately different |
| Bid acting-as tooltip | "Got it" | `apps/web/src/components/layout/acting-as-tooltip.tsx:70` | Acknowledgement, legitimately different |
| Bid lot condition report | "Hide condition report for this lot" | `lot-condition-report-card.tsx:122` | Hide/restore toggle, different action |
| LAX Shop notice (shared) | default "Close" (was "Dismiss") | `apps/shop/src/components/shop-notice.tsx:22`; no caller overrides `dismissLabel` | Fixed by PR |
| Shop basket cancel notice | "Close" (was "Dismiss") | `apps/shop/src/components/basket/shop-basket-cancel-notice.client.tsx:32` | Fixed by PR |
| LAX Account complete-account banner | "Close" (was "Dismiss") | `apps/account/src/components/complete-account-banner.client.tsx:37` | Fixed by PR |
| **lax.art artist application upload error** | **"Dismiss the message about {file}"** | `apps/art/src/components/artist-application/application-work-step.client.tsx:295` | **Miss (B2)** |
| Shared marketing menus | "Close menu" | `marketing-mobile-nav-drawer.tsx:90`, `marketing-phone-menu.tsx:122` | Deliberately kept (N6) |
| Shared cover film | "Close film" | `packages/marketing-ui/src/cover/cover-film.tsx:66` | "Close" plus context, fine |
| Shared cookies dialog | "Close" | `packages/marketing-ui/src/essential-cookies-dialog.tsx:55` | Consistent |
| Signed-in toast | no close button | `packages/marketing-ui/src/marketing-signed-in-toast.tsx` | Deferred to overlays group (N6) |
| `@auction/ui` dialog, sheet, bottom sheet, picker | "Close" | `packages/ui/src/components/ui/{dialog,sheet,bottom-sheet,detached-picker-shell}.tsx`, `packages/ui/src/lax/dialog.tsx:126` | Consistent |
| `@auction/ui` search palette | "Close search" | `packages/ui/src/lax/search-palette.tsx:149` | "Close" plus context, fine |
| Sonner toasts | library default "Close toast" | `packages/ui/src/lax/toaster.tsx:32` | Fine (N7) |
| Staff: shop-admin / Bid admin / staff-ui | "Dismiss", "Dismiss {file}", "Close panel", "Close filters"… | `apps/shop-admin/**`, `apps/web/src/components/admin/**`, `packages/staff-ui/**` | Staff, out of scope per PR |
| Email | no close or dismiss controls | `packages/email/src/templates/*` | n/a |

## Gates

| Command (on `pr1665`) | Result |
|---|---|
| `pnpm install --frozen-lockfile` then `pnpm turbo run build` for the dependencies of the affected apps | 36/36 tasks OK |
| `packages/auth`: `vitest run` | 66 files, 678 tests passed |
| `apps/auth`: `vitest run` | 137 files passed (27 skipped, need DB); 1,687 passed / 188 skipped |
| `apps/shop`: `vitest run` | 129 files, 803 tests passed |
| `apps/art`: `vitest run` | 113 files, 869 tests passed |
| `apps/account`: `vitest run` | 122 files, 1,082 tests passed |
| `apps/web`: `vitest run src/components/layout src/components/marketing src/components/pwa src/lib/marketing` | 156 files, 963 passed / 10 skipped |
| `pnpm typecheck` in `packages/auth`, `apps/auth`, `apps/shop`, `apps/art`, `apps/account`, `apps/web` | All exit 0 |
| `biome check` on the 22 changed files | Clean, no fixes |
| `pnpm lint:client-copy`, `pnpm lint:brand-name` | Pass |
| Old strings in e2e or tests (`Sign up`, `Create LAX Account`, `Create an account`, `Register your account`, `Dismiss…`) | No stale selectors. The remaining `name: "Dismiss"` hits are staff-admin tests, plus a mocked dialog in `marketing-prompt-orchestrator.test.tsx:44` that renders its own "Dismiss" button, so neither is affected |
| `git merge-tree origin/main pr1665` | Clean |
| GitHub CI on `f13ade73` | All completed check runs succeeded, including `ci-result`, `build`, `test`, web vitest 1–8, `browser-gates`, `art-browser-gates`, `account-browser-gates` and `shop-v1-phase-smoke` (4 jobs) |

## Screenshots

All shots are in `review-shots/`, taken with Chromium + Playwright at deviceScaleFactor 2. "375" is 375×812 and "desktop" is 1440×900, in both light and dark (`colorScheme`).

- **Hosted sign-in.** `hosted-login-{before,after}-{light,dark}-{375,desktop}.png`. These are the real `buildHostedLoginHtml` output (Shop client), served with the real `/hosted-auth.css`, fonts, lockups and art through `mountHostedAuthAssets`. Before is `origin/main` and after is `pr1665`. The only difference is "Sign up" → "Create account" in the footer link, which keeps the same teal link style and underline. The link's hit box stays 44px tall (95.6×44 after, 45×44 before). There is no other layout shift, and at 375px it does not wrap.
- **Hosted sign-up.** `hosted-signup-{before,after}-…png`. The button reads "Create LAX Account" before and "Create account" after, at the same size: 343×44 at 375px and 448×44 on desktop.
- **Shop notices.** `shop-notice-{before,after}-{light,dark}-{375,desktop}.png`. This is the real `ShopNotice` component in all four tones, rendered with `react-dom/server` and the compiled Shop stylesheet (`base.css`, `commerce.css`, `elements.css`, `state.css` through `@tailwindcss/postcss`). Both shots use the same `origin/main` CSS, so only the label differs. The basket cancel notice markup is mirrored from its source with the label read from each ref. The only difference is "Dismiss" → "Close". See N5 for the pre-existing 29px height.
- **`styles.ts`.** The diff touches only a CSS comment. On a PR-built page the hosted stylesheet has the same rules, and the screenshots show no visual change apart from the words.

## Not verified

- **Bid and LAX Account icon close buttons were not screenshotted.** That covers the account toast, account notice, email status banner, PWA install prompt, query toast and complete-account banner. They need a running Bid or Account app with a session or a trigger. The change to them is an `aria-label` on an icon-only button with no visible text, and the unit tests pin it (`account-notice.test.tsx`, for example).
- **Bid "How to buy" step and marketing prompt CTA were not screenshotted.** They need the Bid web app running. "Create account" is shorter than "Register your account" and two words longer than "Sign up". Wrapping in the prompt dialog's button at 375px was not checked.
- **lax.art enquiry confirmation card was not screenshotted.** The e2e spec is updated, and `art-browser-gates` passed in CI.
- **Fonts in the Shop notice shots.** The app loads Montserrat and Outfit through `next/font`, which did not load in the static render, so the text uses a fallback face. The same fallback is used before and after.
- **Playwright e2e suites were not run locally.** CI's browser gates passed.
- **Full `apps/web` vitest was not run locally.** I ran only the affected folders; CI's 8 web vitest shards passed.

## Fixes after review

On `fix/create-account-close-labels`, now at `892ccf89`, one normal commit on top of `f13ade73`. It still merges cleanly onto current `origin/main` (`cb97882d`).

### Blocking

- **B1. lax.art "Create an account": fixed.** `apps/art/src/components/artist-application/application-status-views.tsx:252` now reads `<ArtStatusStateLink href={registerHref}>Create account</ArtStatusStateLink>`. The prose "Creating an account takes a minute." stays, as the review says. A new test in `apps/art/src/app/for-artists/apply/page.test.tsx` renders the signed-out apply page. It asserts an `<a>` named exactly "Create account" and no "Create an account<".
- **B2. lax.art upload "Dismiss the message about …": fixed.** `application-work-step.client.tsx:295` is now `` aria-label={`Close the message about ${upload.name}`} ``. This keeps the file name, so several failed uploads stay distinct, and matches Bid's "Close the welcome to {org}". The new `application-work-step.test.tsx` mocks `useApplicationUploads` with a failed upload. It asserts `aria-label="Close the message about sunset.jpg"` and that "Dismiss" does not appear.

### Non-blocking taken

- **N2. Fixed.** `packages/auth/src/hosted-auth-html.test.ts` now pins the sign-up button itself: `/<button [^>]*data-loading-label="Creating account…"[^>]*>Create account<\/button>/`. It no longer passes on any "Create account" text on the page.
- N1, N3 and N5 to N8 are left as the review recommends. They are headings, pre-existing issues or other tickets: N8, the "Register" calendar card that links to `/register`, should be its own ticket. **N4** (lower-case "LAX account" in the `access-invite` email body) is CSW-112 naming, not CSW-111. The email's button already says "Create account and accept", so the email matches the products on the action's name.

### Consistency sweep, re-run on `892ccf89`

Both rows marked **Miss** in the sweep are now **Fixed by PR**. I re-ran the sweep over `apps/*/src` and `packages/*/src`, excluding tests, e2e, staff and admin:
- `git grep -nE ">\s*(Sign up|Create an account|Create LAX Account|Register your account)\s*<"`, and the same strings as quoted literals, returns **no hits**.
- Customer-facing `aria-label`/`label` values starting with "Dismiss", and `>Dismiss<` text, also return **no hits**.

Every remaining row in both tables is "Fixed by PR", "Already consistent", prose, a different action or a documented exclusion. That covers every product (Bid, LAX Shop, LAX Account, lax.art, Event, hosted sign-in) and every email template: the emails have no close controls, and their account-creation button is "Create account and accept".

### Gates (on `892ccf89`)

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile`; `pnpm turbo run build` for `@auction/auth` and `apps/art` and their dependencies | 19/19 tasks OK, including the lax.art production `next build` |
| `apps/art`: `vitest run --maxWorkers=2` | 114 files, 871 tests pass (+1 file, +2 tests) |
| `packages/auth`: `vitest run --maxWorkers=2` | 66 files, 678 tests pass |
| `pnpm typecheck` in `apps/art` and `packages/auth` (server and browser) | exit 0 |
| `biome check` on the 5 changed files | Clean |
| `lint:client-copy`, `lint:brand-name`, `lint:client-boundary`, `lint:ui-guardrails`, `lint:test-mocks`, `lint:layers`, `lint:deps` | All pass |
| GitHub CI on `892ccf89` | All green: `ci-result`, `build`, `test`, `static-checks`, web vitest 1 to 8, `browser-gates`, `art-browser-gates`, `account-browser-gates`, `ui-chromium` and `shop-v1-phase-smoke` (4 parts) |

### Screenshots

All are in `review-shots/fixes/`, taken in Chromium + Playwright at deviceScaleFactor 2: 375×812 and 1440×900, light and dark (`.dark` class plus `colorScheme`). I rendered the real components with `react-dom/server` and styled them with the compiled lax.art stylesheets from this branch's production build (`apps/art/.next/static/css/*`). The "before" shots are the same render with only the old string put back, so each pair differs only in the words.

- `art-apply-{before,after}-{light,dark}-{375,desktop}.png`: the signed-out "Sign in to apply" state. "Create an account" becomes "Create account" in the same outlined button, 271×44 at 375px both before and after. There is no wrap and no layout shift.
- `art-upload-{before,after}-…png`: two failed uploads, each with its X. The X is unchanged on screen, still 44×44. Only its accessible name changes, from "Dismiss the message about {file}" to "Close the message about {file}", as read from the DOM.

Not verified: the running lax.art app with a real session or upload. Running it needs the identity and Shop services, and the app refuses to start without `LAX_BID_PUBLIC_URL`/`WEB_ORIGIN`. CI's `art-browser-gates` covers the app end to end.

## Final recheck

Verdict: FIX FIRST

I rechecked PR head `892ccf89`, merged onto current `origin/main` (`47439b96`). The merge is clean. I did not change the PR branch.

### Blocking items from the review

- **B1: fixed.** `application-status-views.tsx:252` now says "Create account". The new test in `apps/art/src/app/for-artists/apply/page.test.tsx` pins it. In the screenshot `review-shots/fixes/art-apply-after-dark-375.png` the outlined button reads "Create account" and does not wrap.
- **B2: fixed.** `application-work-step.client.tsx:295` is now `` `Close the message about ${upload.name}` ``. `application-work-step.test.tsx` pins it. The X looks the same in the screenshots (light and dark, 375px and desktop).
- **N2: fixed.** The hosted sign-up test now matches the `<button …>Create account</button>` markup.

### Consistency sweep: not complete

"Fixes after review" says the re-run sweep found no hits. That sweep only looked for exact strings and quoted literals, so it missed two customer-facing labels for the same action. Both were already on the merge-base, and both are still on `892ccf89`:

- **F1. LAX Shop, guest order account offer (CSW-111).** In `apps/shop/src/components/checkout/guest-account-offer.tsx:25`, the button-styled link reads **"Create your LAX account"**. Two live pages render it: `apps/shop/src/app/checkout/confirmation/page.tsx:228` (the order confirmation page) and `apps/shop/src/app/orders/guest/page.tsx:132` (the guest order page). This is the same action and control type as B1. Change it to `Create account`. The body sentence "Create a LAX account with {email}…" is prose and can stay.
- **F2. Bid, `/verify-email` (CSW-111).** In `apps/web/src/components/auth/verify-pending-actions.tsx:51`, the link to `/register` reads **"Wrong address? Sign up again"**. `apps/web/src/app/(task)/verify-email/page.tsx:96,123` renders it. "Sign up" is exactly the wording this PR removed elsewhere. A suggested replacement is "Wrong address? Create account again", or "Wrong address? Start again" if a repeat "Create account" reads oddly.
  - `apps/web/src/components/auth/verify-pending-missing-email.tsx:23` has the same "Sign up again" button-link, but nothing imports `VerifyPendingMissingEmail`, so it is dead code. Fix it at the same time, or delete it.

Nothing else turned up. The email templates have no account-creation or close controls apart from `access-invite`'s "Create account and accept"; `shop-order-receipt` and `verify-email` only use the phrase in prose. Every customer-facing close label is "Close", "Close {context}", or one of the documented exclusions. The five commits on main since the review add no new variants.

### Gates (on `892ccf89` merged with `origin/main` `47439b96`)

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile`; `pnpm turbo run build` for auth, art, shop, web, account and their dependencies | 41/41 tasks OK |
| `vitest run --maxWorkers=2` in `packages/auth` | 66 files, 678 tests pass |
| in `apps/art` | 115 files, 874 tests pass |
| in `apps/shop` | 130 files, 811 tests pass |
| in `apps/account` | 123 files, 1,087 tests pass |
| in `apps/auth` | 137 files pass, 27 skipped (need a DB); 1,687 tests pass, 188 skipped |
| in `apps/web`, on `layout`, `marketing`, `pwa`, `auth` and `lib/marketing` | 163 files; 990 tests pass, 10 skipped |
| `typecheck` in `packages/auth`, `apps/art`, `apps/shop`, `apps/account`, `apps/auth`, `apps/web` | All exit 0 |
| `biome check` on the PR's changed files | Clean |
| `lint:client-copy`, `brand-name`, `client-boundary`, `ui-guardrails`, `test-mocks`, `layers`, `deps` | All pass |
| GitHub CI on `892ccf89` | 41/41 check runs pass |

### To ship

Fix F1 and F2 (a two-line copy change), and add or adjust a test for each. That makes this SHIP. Everything else stands as recorded above.

## Fixes after recheck

These were fixed on `fix/create-account-close-labels` in `556dda36`. `origin/main` was merged in first (no rebase).

### F1 and F2

- **F1. LAX Shop guest order offer.** Fixed.
  - `apps/shop/src/components/checkout/guest-account-offer.tsx` now reads "Create account" (was "Create your LAX account"). This covers the order confirmation and guest order pages.
  - The sentence "Create a LAX account with {email}…" is prose and stays.
  - Test: new `guest-account-offer.test.tsx` checks a link named exactly "Create account" that carries the email, no "Create your LAX account", and the prose still present.
- **F2. Bid `/verify-email`.** Fixed.
  - `apps/web/src/components/auth/verify-pending-actions.tsx` now reads "Wrong address? Start again" (was "Sign up again"). "Start again" avoids saying "Create account" twice on a page reached right after creating one.
  - `verify-pending-missing-email.tsx` had no importers (checked across `apps/` and `packages/`), so it's deleted.
  - Test: `verify-pending-actions.test.tsx` checks the link name, its `/register` href, and that "sign up" doesn't appear.

### Sweep by meaning

I searched for the same actions under other words, not just the earlier exact strings. The sweep covered every product (Bid, LAX Shop, LAX Account, lax.art, Event, hosted sign-in, `marketing-ui`, `@auction/ui`) and every email template.

- **Account creation.** Searched for "sign up" in any form; "create an / your / a / a LAX account"; "open an account"; "join"; "get started"; "register …"; and every link to `/register`, `intent: "signup"`, `registerHref` or `createAccountHref`, read with its label.
  - **One more miss, fixed:** on Bid's invitation accept page (`apps/web/src/app/(task)/invitations/accept/[token]/page.tsx`), the signed-out outline button read "Create a LAX account". It now reads "Create account". That matches the access-invite email's "Create account and accept" and the other invitation page. Test: new `page.test.tsx` beside it checks the link name and `intent=signup`.
  - **Left on purpose:**
    - "Register" / "Register to bid" (sale cards and rows, promo CTA, bid dialog): a different action, as the review's table says, with N8 as its own ticket.
    - "Register an organisation" (switcher, seller step): a different action.
    - "Join {org}" and "Join us at the saleroom": different actions.
    - The hosted sign-up heading "Create your LAX Account": a heading (N1).
    - Prose sentences: `buy`, `buy-journey-content`, `bid-entry`, `basket`, `shop-order-receipt`, `verify-email`, `account-deletion-completed` and the `access-invite` body (N4).
    - The only other "sign up" left is a code comment (`legal-links.ts`).
    - Email buttons: only `access-invite` creates an account, with "Create account and accept".
- **Close.** Searched for `aria-label`s and visible text with "Dismiss", "Hide", "Close …", "Cancel", "Exit", "Not now", "No thanks" and "Maybe later", and for `dismissLabel` / `closeLabel` overrides.
  - Every customer-facing close is "Close", "Close {context}" ("Close the welcome to {org}", "Close the message about {file}", "Close search", "Close film") or a documented exclusion ("Close menu", N6).
  - "Close exports panel" is staff only: `ExportTray` is used only by `AdminExportShellClient`.
  - "Hide condition report" is a hide/restore toggle.
  - "Not now" (PWA install prompt, organisation invitation) declines an offer. It doesn't close a surface, and the PWA prompt keeps its own "Close" X.
  - Emails have no close controls.

### Checks run

- `apps/shop`: `vitest --maxWorkers=2` passes (812 tests).
- `apps/web`: `vitest --maxWorkers=2` on `components/auth`, `components/layout`, `components/marketing` and `src/app`: 152 files, 883 tests pass (10 skipped).
- `turbo typecheck` for `@auction/web` and `@auction/shop` with dependencies: 38/38.
- `turbo build` for `@auction/shop` and `@auction/web` with dependencies: 39/39.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `staff-legacy-shell`, `web-barrel-imports`, `client-boundary`, `test-mocks`, `deps` and `layers`. All pass.

### Visual check

- What was rendered, with each app's compiled CSS from the build above:
  - the real `GuestAccountOffer`;
  - the real `VerifyPendingActions`;
  - the invitation page's two-button block, mirrored with the real `Button`, before and after.
- Where: light and dark, at 375px (touch) and 1280px.
- Results:
  - Only the words change.
  - "Create account" sits on one line in the Shop outline button and the invitation button, both 44px tall.
  - "Wrong address? Start again" is one line.
- These screenshots are not committed.

## Final recheck (head 556dda36)
Verdict: SHIP

Rechecked PR head `556dda367e6f2b2d8ee52e53c251052b4e617e81`, merged locally onto the current `origin/main` at `1df7caeb`, with no conflicts. The PR branch was not changed. This file has one review line: the review, its fixes, the recheck and the fixes after the recheck. I covered every finding in it.

### Blocking items, on the current head

- **B1**, lax.art apply page (`application-status-views.tsx:252`): fixed. It reads "Create account".
- **B2**, lax.art upload X (`application-work-step.client.tsx:295`): fixed. It reads `` `Close the message about ${upload.name}` ``.
- **F1**, Shop guest order offer (`guest-account-offer.tsx:25`): fixed. It reads "Create account". The prose "Create a LAX account with {email}…" stays.
- **F2**, Bid `/verify-email` (`verify-pending-actions.tsx:51`): fixed. It reads "Wrong address? Start again" and still links to `/register`. The dead `verify-pending-missing-email.tsx` is deleted.
- **The invitation accept page** (`(task)/invitations/accept/[token]/page.tsx:92`), found in the fixes: fixed. It reads "Create account".
- **N2**: fixed. The hosted sign-up test pins the `<button>` markup.

### My own sweep by meaning, across every product and email

Excluding tests, e2e, staff and admin, I grepped `apps/*` and `packages/*` for:
- sign up / signup, create (an / your / a / a LAX) account, open an account, register (your / for an) account, get started, join, new to LAX, make or set up an account;
- every link to `/register`, `registerHref`, `createAccountHref` and `intent: "signup"`, read with its label;
- close-type names (Dismiss, Hide, Close…, Exit, Cancel, Not now, No thanks, Maybe later, Got it), `dismissLabel` / `closeLabel`, and sr-only close text.

**Account creation.** Every control that creates an account reads "Create account":
- Bid: footer, `/register`, task header, `/buy`, marketing prompt, "How to buy" step, both invitation pages;
- Shop: footer and guest offer;
- lax.art: footer, mobile auth, `/register`, enquiry card, apply page;
- Event: RSVP;
- marketing-ui: account entry;
- hosted auth: sign-in link and sign-up button;
- email: `access-invite`, "Create account and accept".

What's left is prose, headings, legal text or a different action. Examples:
- "Create an account before bidding…" and "Sign in or create a LAX Account to pay";
- the hosted heading "Create your LAX Account" (N1);
- the privacy and terms text;
- "Register to bid", "Register an organisation", "Join {org}".

**Close.** Every customer-facing close is "Close" or "Close {context}" ("Close the welcome to {org}", "Close the message about {file}", "Close search", "Close film"), or a documented exclusion ("Close menu", N6).
- "Close {organisation}" in `leave-or-close-card.tsx` closes an organisation, which is a different action.
- "Close exports panel" is staff-only.
- No customer-facing "Dismiss" label remains, and emails have no close controls.

### Checks on the merge with `origin/main`

- CI is green on `556dda36`: 41 of 41 check runs pass, including `ci-result`, `build`, `test`, `static-checks`, web vitest 1 to 8, `browser-gates`, `art-browser-gates`, `account-browser-gates`, `ui-chromium` and `shop-v1-phase-smoke` (4 parts).
- `vitest --maxWorkers=2`, all passing:

  | Package | Files | Tests |
  |---|---|---|
  | `packages/auth` | 66 | 697 |
  | `apps/art` | 116 | 878 |
  | `apps/shop` | 131 | 812 |
  | `apps/account` | 123 | 1,087 |
  | `apps/auth` | 137 (27 skipped, need a DB) | 1,687 (188 skipped) |
  | `apps/web` (`components/auth`, `layout`, `marketing`, `pwa`, `lib/marketing`, `src/app`) | 218 | 1,312 (10 skipped) |

- `typecheck` passes in all six packages.
- Production builds: `apps/shop` `next build`, `apps/art` `next build` and `apps/web` `next build` all pass.
- `biome check` on the changed files is clean.
- Guardrails, all passing: `ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps`, `staff-legacy-shell`, `layers`, `datetime` and `e2e-tags`.

### Screenshots

12 shots, not committed:
- the real `ApplicationSignInView` (lax.art CSS), `GuestAccountOffer` (Shop CSS) and `VerifyPendingActions` (Bid web CSS), each with its app's compiled CSS from the builds above;
- in light and dark, at 375px (touch) and 1280px.

Results:
- "Create account" sits on one line in lax.art's outlined button (335×44 at 375px) and in Shop's outlined link (309×44 at 375px).
- "Wrong address? Start again" is one line, 44px tall.
- Only the words changed.

### Not blocking (follow-ups)

- **N8 reaches further than recorded.** "Register to bid" links to `/register`, the "Create account" page, in three places:
  - `sales-calendar-grid-card.tsx:25`;
  - `sales-auction-row.tsx:24`;
  - `marketing-bid-promo-cta.tsx`, whose default `registerHref` is shown on `/sales` and `/search`.

  It names the user's goal, not the account step, and it's not in this PR's diff, so it stays a separate ticket. That ticket should cover all three.
- **Shop's guest-offer link is 36px tall at 1280px.** It's 44px at 375px. The class is unchanged from `main`, so this is the same pre-existing pattern as N5.
- **The PR body is stale.** It doesn't list the lax.art apply page and upload X, the Shop guest offer, `/verify-email` or the invitation page, and its test counts predate the fixes. Updating it before merge would keep the record accurate.
- N1 and N3 to N7 stand as recorded above.
