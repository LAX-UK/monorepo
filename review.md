Verdict: FIX FIRST

# Review of #1658: a shared Button with no variant is the primary (CSW-24)

Head reviewed: `9a1e6a4b` (one commit on top of `origin/main`).

## Summary

The one-line change, `defaultVariants.variant: "default"` → `"primary"`, is the change plan §7 PR 3 asks for. It is safe for
Account, where no call site changes. It adds no navy, no new face and no logo change.

It does not close CSW-24 as claimed, and it adds a new split in Bid onboarding:

1. **Two call sites that CSW-24 cites are still the old look.** Both name `variant="default"` explicitly, so the new
   default does not reach them:
   - `apps/art/src/app/global-error.tsx:26`, lax.art "Try again".
   - `apps/shop/src/components/account/shop-account-shell.tsx:83`. `ShopAccountLinkButton` defaults to
     `variant = "default"`, so the Shop primaries on `/sign-in-error`, `/signed-out`, `/session-expired` and
     `/account/disabled` stay as before.

   I checked this on the PR build: `/sign-in-error` "Try again" still computes to black, `#fff` label and the
   `0 1px 3px` shadow. Basket "Checkout" is cta (cream label, flat). The Shop half of the row is still open.
2. **New split in the Bid organisation onboarding wizard.** The type, details, documents and connect steps have no variant,
   so they become primary: cream label, flat. The identity step's button is `KycVerificationLauncher`, which defaults to
   `variant = "default"` (`kyc-verification-launcher.tsx:45`). It is used with no variant in
   `org-identity-step-client.tsx:96`, `identity-onboarding-verify-client.tsx:110` and `connect-workspace.tsx:198`. So one
   step of the same wizard keeps the white label and shadow while its neighbours change. Before this PR all five matched.
3. **lax.art still has two primaries side by side**, which is the defect CSW-24 describes:
   - The artwork "Enquire" trigger (`art-enquiry-sheet.client.tsx:70`, no variant) becomes primary.
   - The general enquiry trigger (`art-general-enquiry-sheet.client.tsx:73`, `triggerVariant = "default"`) does not.
   - The same goes for the follow button's following state (`art-artist-follow-button.client.tsx:28`).
   - The same goes for the first action on editorial cards and selling routes (`art-editorial-card.tsx:66`,
     `art-selling-routes.tsx:36`, `index === 0 ? "default" : …`).

**To ship:** in this PR, or as a stated follow-up that the PR text names before it claims CSW-24, point those primaries at
`primary` (or drop the variant):

- `ShopAccountLinkButton` default
- lax.art `global-error.tsx`
- Bid `global-error-shell.tsx:26` (same pattern)
- `KycVerificationLauncher` default
- `triggerVariant` and `followingVariant` defaults
- the two `index === 0` primaries

Leave the chip-like uses on `default`. They are not primary actions:

- `art-help-index.tsx:80` selected chip
- `date-range-picker.tsx:92,102` presets
- `analytics-debug-panel.tsx:112`

Each converted site is the same subtle change listed below. Then the one-primary claim holds.

Also fix this nit: `button.tsx` now has two stacked JSDoc blocks above `default`. The first, "Filled buttons never fade…",
describes all filled variants and is now an orphan that tooling attaches to nothing. Merge it into the variants comment or
move it above `FILLED_STATES`.

## What changes visually (per product token values)

| Product | Before (`default`) | After (`primary`) |
|---|---|---|
| Bid web, Shop, lax.art (light) | `#000` fill, `#fff` label, `shadow` (0 1px 3px / 0 1px 2px at 10%) | `#000` fill, cream `#f2f1df` label, no shadow |
| Bid web, Shop, lax.art (dark) | paper `#f6f4ee` fill, `#000` label, shadow | the same fill and label, no shadow |
| LAX Account | ink fill, `#fff` label | would be teal, **but no Account call site changes** (all pass a variant) |

- Hover mixes toward the label colour in both cases, so the hover step is the same size.
- The focus ring moves from `ring-primary` to `ring-ring`. In Bid that is `--lax-focus`, which is `--lax-fg` (ink). In
  Shop and lax.art it is obsidian or cream. So the ring is ink-on-light either way.
- Radius (6px), height (`lg`, 44px) and font (Outfit) are unchanged. I measured all of these in the browser, before and
  after.

This is the documented CTA look: ink in Bid, Shop and lax.art, and no navy. It follows the accent rule.

## Every call site whose look changes, and my judgement

I found these with a TypeScript AST scan of every `.ts`/`.tsx` under `apps/` and `packages/`. The scan covers:

- the shared `Button` and `buttonVariants` imported from `@auction/ui`, `@auction/ui/components/button` or the relative
  path, with no `variant` or a dynamic one;
- the wrappers that forward `variant` (`LoadingButton`/`AsyncButton`, Account's `Button`/`LoadingButton`,
  `ShopCommerceButton`, `SendVerificationEmailButton`, `ExportButton`, `KycVerificationLauncher`, carousel and calendar).

Each wrapper's default was resolved by hand. Tests and stories are left out.

### Bid web: change is right (primary action, now matches the cta beside it)

| Site | Control | Judgement |
|---|---|---|
| `(task)/onboarding/organisation/step/connect/org-connect-step-client.tsx:111` | "Continue to identity verification" | Right. See finding 2 for the identity step. |
| `…/step/details/org-details-step-client.tsx:328` | "Continue" | Right |
| `…/step/documents/org-documents-step-client.tsx:191` | "Continue" | Right |
| `…/step/type/org-type-step-client.tsx:146` | "Continue" | Right |
| `components/auth/account-onboarding-form.tsx:152` | "Continue" | Right |
| `components/auth/step-up/setup-password-prompt-dialog.tsx:29` | "Set up a password" | Right |
| `components/auth/step-up/step-up-dialog.tsx:24` | "Sign in again" | Right |
| `components/auth/verify-pending-actions.tsx:35` | "Resend…" | Right, it is the page's main action |
| `components/exports/export-confirm-sheet.tsx:91` | "Start export" / "Download CSV" | Right |
| `components/onboarding/buyer-onboarding-route-error.tsx:26` | "Try again" | Right |
| `components/onboarding/recommendation-watchlist-button.tsx:28` | watch toggle (`aria-pressed`) | Acceptable. The fill is the same, only the label tone and shadow change. A toggle on a primary fill is existing design. |
| `components/pwa/ios-install-sheet.tsx:44` | "Got it" | Right |
| `components/pwa/pwa-install-prompt.tsx:100` | "Install" | Right |
| `components/legal-entity/buyer-agents/authorise-buyer-agent-dialog.tsx:351` | `LoadingButton` "Authorise" / "Save" | Right |
| `packages/marketing-ui/src/marketing-directory.tsx:100`, used by `artist-directory-shell.tsx` | "Search" | Right |
| `packages/ui/src/components/ui/wizard-nav.tsx:102`, used by the Bid submission wizard footer and the lax.art application form | "Next" | Right |
| `packages/ui/src/components/ui/date-time-picker.tsx:122`, used only by `rhf-date-time-picker.tsx`, which has no importers | "Done" | No live effect |

### Bid web: class overrides already set the colours, so almost no change

- `components/onboarding/buyer-interests-form.tsx:49`. `onboardingPrimaryButton` sets its own fill, label, shadow and
  hover. Only the pressed fill changes: `active:` mixes cta instead of primary. That pressed state was already off-palette
  and still is.
- `features/saleroom/components/display/saleroom-display-pairing.tsx:38,49,61`. `bg-neutral-100` and `text-neutral-950`
  override the fill and label. The shadow goes and the pressed fill changes in the same way. This is existing behaviour and
  low visibility (the display pairing screen).

### lax.art: change is right (this is the row's own complaint)

| Site | Control |
|---|---|
| `components/artist-application/application-status-views.tsx:136,165,189` (cited in CSW-24) | "Follow it in LAX Account", "Open the artist portal" |
| `components/enquiry/art-enquiry-form.client.tsx:194` (cited in CSW-24) | "Send enquiry" |
| `components/enquiry/art-enquiry-sheet.client.tsx:70` | "Enquire" trigger |
| `components/enquiry/art-enquiry-confirmation.tsx:42` | follow-up link |
| `components/artist-application/for-artists-page.tsx:18` | "Apply to join" (screenshots) |
| `app/art-hub/page.tsx:139` | collecting CTA |
| `components/editorial/editorial-block-renderer.tsx:228` | editorial block button |
| `components/search/art-search-form.tsx:55` | "Search" (desktop only; screenshots) |
| `packages/marketing-ui/src/marketing-audio-player.tsx:90` (lax.art, 3 uses) | round 48px play/pause. Right: ink with cream glyph, flat. |

- `components/search/art-search-browse-card.tsx:35`: the classes set a cream fill and an obsidian label. Only the shadow
  goes and the pressed fill changes. Acceptable.

### LAX Shop

- `app/artworks/[slug]/error.tsx:15` "Try again" goes through `shopButtonClassName("default", …)`, which adds no
  colour class. It becomes primary: cream label, flat. That is right, and it now matches "Checkout". The `"default"`
  passed to `shopButtonClassName` is now misleading, so `"cta"` would say what it draws. Nit.
- Unchanged, but it should change (finding 1): `ShopAccountLinkButton` primaries.

### LAX Account, Bid admin, LAX Admin

- Account: no change. Every shared `Button` and `LoadingButton` call goes through `components/account-button.tsx` with
  an explicit variant. No teal spreads to new places.
- Bid admin and LAX Admin: no live change. Staff use `@auction/staff-ui`, which is built on the lax button.
  `apps/shop-admin/src/test/radix-stubs.tsx:55` is a test stub.

### Wrappers with their own default, so no change

These keep their own default:

- `ShopCommerceButton` (`cta`)
- `SendVerificationEmailButton` (`outline`)
- `ExportButton` (`outline`)
- carousel arrows (`outline`)
- calendar day buttons (`ghost`)
- `ConfirmDialog` (`confirmVariant[tone]`)
- `guest-checkout` `SignInButton` (required prop)

## Screenshots

These are local production builds of lax.art and Shop, before (`origin/main`) and after (this PR), in light and dark at
375px and 1280px, cropped to the button. They are in `shots/` on this branch:

- `for_artists`: lax.art "Apply to join";
- `search`: lax.art "Search" (desktop only, so 1280px only);
- `artworks_boom`: the Shop artwork error "Try again".

The computed styles match the table above. No layout shift, the same height (44px; 36px for Shop's standard scale), no
horizontal scroll.

## Accessibility

- In light mode, cream `#f2f1df` on `#000` is about 18.6:1. White was 21:1. Both are far above 4.5:1.
- Dark mode is unchanged apart from the shadow.
- The focus ring is still visible, and it is ink or cream from the product token.
- Disabled states use the same `FILLED_STATES` pair on both variants, so they do not change.

## Tests and checks

- `packages/ui` `vitest --maxWorkers=2`: 95 files, 861 tests passed. The two new tests pin the default and the named
  `default` look.
- `apps/art`: 113 files, 869 passed.
- `packages/marketing-ui`: 119 files, 771 passed.
- `apps/web` call-site folders (onboarding, auth, exports, pwa, kyc, saleroom display, task onboarding): 19 files, 85
  passed.
- `tsc` is clean for `packages/ui`, `apps/art`, `apps/shop` and `packages/marketing-ui`.
- `next build` succeeds for lax.art and Shop, with their dependency graph.
- Guardrails all pass: biome, ui-guardrails, client-boundary, deps, layers, datetime, client-copy, brand-name, legal-names,
  compositor, test-mocks, bid-public-kit and web-guardrails.
- Missing: no test pins the converted call sites. When finding 1 is fixed, a test that renders `ShopAccountLinkButton` and
  `KycVerificationLauncher` with no variant and expects `bg-cta-bg` would stop them drifting back.

## Code quality

- It is a minimal, single-property change, as design rule 1 asks.
- Keeping `variant="default"` as an opt-in is reasonable for staged migration. But the variant is now a second primary that
  pages can still pick. A follow-up could deprecate it (JSDoc `@deprecated`, plus a guardrail that flags new
  `variant="default"` on client surfaces). Then CSW-24 cannot come back.

## Earlier review on this branch

The review in commit `3db98037` was written independently, at the same time, and also says **FIX FIRST**. Its
`review-shots/` folder stays on this branch.

We agree on:

- the Shop half of CSW-24 (`ShopAccountLinkButton`);
- Account having no change;
- the call-site list.

Where this review differs:

- **Shop artwork error "Try again" (`artworks/[slug]/error.tsx:15`) does change.** The earlier review says
  `shopButtonClassName` wins. But in a Shop production build, before and after, the button computes to a `#fff` label
  with a shadow on `main`, and a cream `#f2f1df` label with no shadow on this PR. See `shots/1658-*-artworks_boom-*`.
  `shopButtonClassName("default", …)` adds no colour class, so the kit variant decides the colour.
- **The `KycVerificationLauncher` default is a blocker here, not a later clean-up.** It sits in the same organisation
  onboarding wizard as the four "Continue" steps this PR changes. After this PR, one step of that flow draws a different
  primary from its neighbours (finding 2).
- I also flag the remaining lax.art `"default"` primaries (finding 3), `global-error` in lax.art and Bid, and the orphaned
  JSDoc block.

## Fixes after review

Fixed on `feat/ui-button-default-primary` in `9e0938d7` and `9f066785`, after merging `origin/main` (`d2b23256`) in. This covers the findings of this review and of the earlier review in `3db98037`.

### Findings

1. **Shop half of CSW-24 (`ShopAccountLinkButton`).** Fixed.
   - It now defaults to `variant = "primary"`, and its type is `"primary" | "outline" | "secondaryOutline"`.
   - On the production build, "Sign in again", "Try again" and "Contact support" (`/signed-out`, `/session-expired`, `/sign-in-error`, `/account/disabled`) compute:
     - light: `rgb(0,0,0)` fill, `rgb(242,241,223)` label, no shadow;
     - dark: `rgb(246,244,238)` fill, black label;
     - 44px, the same as "Checkout".
   - Test: `apps/shop/src/components/account/shop-account-link-button.test.tsx`.
2. **lax.art `global-error.tsx` and Bid `global-error-shell.tsx`.** No change needed after merging `main`.
   - lax.art's global error is now `GlobalErrorPage` from `@auction/ui/lax` (#1656), which doesn't use the shared `Button`.
   - The only `global-error-shell` in the tree is `apps/shop-admin/.../global-error-shell.client.tsx`, which uses `StaffButton variant="primary"`.
3. **`KycVerificationLauncher` defaults to `"default"` (organisation onboarding split).** Fixed.
   - It now defaults to `primary`, typed `"primary" | "outline" | "secondary"`, and no caller passed `"default"`.
   - The identity step now matches the four "Continue" steps. Callers that pass `buttonClassName` (`identity-start-actions`, `verify-identity`) keep their own look.
   - Test added to `kyc-verification-launcher.test.tsx`.
4. **lax.art `"default"` primaries.** Fixed. They're now `primary`:
   - `ArtGeneralEnquirySheet`/`Panel` `triggerVariant`;
   - `ArtArtistFollowButton` `followingVariant`;
   - the `index === 0` action in `art-editorial-card.tsx` and `art-selling-routes.tsx`.

   The chip-like uses stay on `default`: `art-help-index.tsx:80`, the `date-range-picker` presets and `analytics-debug-panel.tsx:112`.
   - Test: `apps/art/src/components/primary-actions.csw24.test.tsx`. It fails on the old code.
   - Computed with lax.art's compiled CSS: "Following", "Send a message" and "Sell with LAX" are identical to `variant="cta"` in both themes, at 44px. The second route stays outlined.
5. **Orphaned JSDoc in `button.tsx`.** Fixed. The "Filled buttons never fade…" note now sits on the `variant` map.
6. **Shop artwork error passes `"default"` to `shopButtonClassName`.** Fixed. It now uses `variant="cta"` and `shopButtonClassName("cta", "standard")`, which is the look it already drew, plus Shop's cta hover and press.
   - In the production build it's cream on ink with no shadow: 36px on desktop, 44px on touch.
   - Not caused by this PR: the artwork error route doesn't pick up `html.dark`, so it renders light in dark mode. It needs its own fix.
7. **PR body leaves out call sites** (earlier review). Fixed in the PR description. It lists `wizard-nav`, `date-time-picker`, the buyer-agent `LoadingButton`, the `LoadingButton` pass-through and every converted wrapper.
   - Wizard captures: `WizardNav` "Continue" and the picker "Done" with lax.art's CSS beside `cta`. They're identical in both themes at 44px.
   - They're described in the PR, not attached, because screenshots aren't committed.
8. **Missing tests pinning converted call sites.** Fixed by the four tests above.

### Not done here

- `exports/export-button.tsx` still allows `"default"`, but its default is `outline`, so nothing is drawn in the old look.
- Deprecating `variant="default"` with a guardrail is a later group 7 PR, as both reviews suggest. It's named in the PR's residual risk.

### Gates

- `vitest --maxWorkers=2`, all pass:
  - `packages/ui`: 914;
  - `apps/art`: 879;
  - `apps/shop`: 813. One unrelated test failed once under load and passed on rerun.
  - `apps/web` `kyc`, `onboarding`, `connect`, `(task)` and `verify-identity`: 64.
- `tsc` passes for `packages/ui`, `apps/art`, `apps/shop` and `apps/web`.
- `next build` passes for `apps/art` and `apps/shop`.
- `biome check`. `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`: all pass.

## Final recheck (head 9f066785)
Verdict: SHIP

Re-checked on `9f066785`, the current PR head. It merges cleanly with today's `main` (`1df7caeb`, which now includes #1659 and #1661).

### Every finding from both reviews

| Finding | Source | Status on `9f066785` |
|---|---|---|
| Shop half of CSW-24: `ShopAccountLinkButton` defaults to `"default"` | both reviews, must fix | **Fixed.** Defaults to `primary`, type `"primary" \| "outline" \| "secondaryOutline"`. |
| `KycVerificationLauncher` default splits organisation onboarding | this review, must fix; earlier review, should fix | **Fixed.** Defaults to `primary`. Test added. |
| lax.art `"default"` primaries: `triggerVariant`, `followingVariant`, `index === 0` on editorial card and selling routes | this review, must fix | **Fixed.** All are `primary`. `primary-actions.csw24.test.tsx` pins them, and the second route stays `secondaryOutline`. |
| lax.art and Bid `global-error` | this review | **No change needed.** On `main`, lax.art uses `GlobalErrorPage`, which doesn't use the shared `Button`. No Bid `global-error-shell` uses it either. |
| Orphaned JSDoc in `button.tsx` | this review, nit | **Fixed.** The note now sits on the `variant` map. |
| Shop artwork error passes `"default"` to `shopButtonClassName` | this review, nit | **Fixed.** `variant="cta"` with `shopButtonClassName("cta", "standard")`. |
| PR body leaves out `wizard-nav`, `date-time-picker`, buyer-agent `LoadingButton`, `LoadingButton` pass-through | earlier review, must fix | **Fixed.** All four are listed in the PR description. |
| No test pins the converted sites | this review | **Fixed.** Four tests: `button.test.tsx`, `shop-account-link-button.test.tsx`, `kyc-verification-launcher.test.tsx`, `primary-actions.csw24.test.tsx`. |
| Chip-like `default` uses (`art-help-index`, `date-range-picker`, `analytics-debug-panel`) | this review | **Correctly kept** on `default`. |
| `export-button.tsx` allows `"default"`; deprecating `variant="default"` | both reviews, later | **Open as planned.** Named in the PR's residual risk. It defaults to `outline`, so nothing draws the old look. |

### Every call site whose look changes is intended

- The kit default change reaches the same 35 untyped sites both reviews listed. All are primary actions, or set their own fill. The PR's five wrapper changes add:
  - Shop account link buttons (4 pages);
  - the Bid KYC launcher (3 callers);
  - lax.art "Send a message", "Following" and the first editorial and selling actions.
- I re-scanned for `variant="default"` and `? "default"` on `9f066785`. Every remaining use is one of these:
  - the chip-like toggles above;
  - a non-Button component (Alert, Badge, Countdown, Toggle, EmptyState, accordion, back link);
  - `bid-blocker-notice.tsx:37`.
- No call site changes look by accident. Account still gets no teal, and the admins are unaffected.
- **New follow-up, not blocking:** in `apps/web/src/components/bid/bid-blocker-notice.tsx:37`, the "email" action passes `variant="default"` to `SendVerificationEmailButton`. The "link" action in the same switch is `variant="primary"`. So a bid-blocker notice draws its one action in the old look or the new one, depending on the blocker.
  - Neither review caught it, and this PR doesn't touch it, so it isn't a regression. Bid isn't in CSW-24's audit row.
  - Fix it in the later group 7 PR that deprecates `variant="default"`.

### Screenshots and computed styles

These are in `final-shots/` on this branch: production builds of Shop and lax.art on `9f066785`, light and dark (`lax_theme` cookie), at 375px with touch and at 1280px.

| Page | Primary | Light | Dark |
|---|---|---|---|
| Shop `/signed-out` | "Sign in again" | `rgb(0,0,0)` / `rgb(242,241,223)`, no shadow (all box-shadow layers transparent), 44px | `rgb(246,244,238)` / black, 44px |
| Shop `/sign-in-error` | "Try again" | same | same |
| Shop `/account/disabled` | "Contact support" | same | same |
| Shop `/artworks/boom` (stub answers 500) | "Try again" | same, 44px touch / 36px desktop | same. It's dark with the cookie set. |
| lax.art `/for-artists` | "Apply to join" | same, 44px | same |

- The outline buttons beside them ("Continue browsing", "Return home") keep their own look and `shadow-sm`. No horizontal scroll at 375px. Outfit throughout, logo unchanged, and no navy (the CTA is ink).
- I couldn't render the CMS-driven lax.art pages (`/how-to-sell`, `/contact`) offline: they answer "Page unavailable" without content. The selling-route, enquiry-trigger and follow-button changes rely on `primary-actions.csw24.test.tsx` and the computed captures in the fixes log.

### Gates on `9f066785`

- `vitest run --maxWorkers=2`, all pass:
  - `packages/ui`: 101 files, 914 tests;
  - `apps/art`: 116 files, 879 tests;
  - `apps/shop`: 131 files, 813 tests;
  - `apps/web` `kyc`, `onboarding`, `connect`, `(task)`, `auth` and `bid`: 26 files, 105 tests.
- `tsc --noEmit` is clean for `packages/ui`, `apps/art`, `apps/shop` and `apps/web`.
- `next build` passes for `apps/shop` and `apps/art`.
- `biome check` on the changed files.
- 14 guardrail lints pass: `ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`.
- CI on `9f066785`: all 41 checks pass, including `ci-result`, `static-checks`, `build`, `test`, `ui-chromium`, `browser-gates`, `art-browser-gates` and `account-browser-gates`.

Every blocking item from both reviews is fixed, and nothing new broke. The `bid-blocker-notice` split is a pre-existing follow-up.
