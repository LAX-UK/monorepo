Verdict: SHIP

# Review of #1586: Shop "Resume payment" and the crash page use the Shop commerce button

Plan: phase-4 fix plan, group 7 PR 1 (CSW-27). Reviewed head `b04daaa4` against `origin/main` `aece38ae`.

## Plan conformance

- CSW-27 asks for `ShopCommerceButton` `cta` with a loading state on "Resume payment" and on the crash page buttons. Both
  now use `ShopCommerceButton` / `ShopCommerceOutlineLink`, and the raw `.shop-detail__cta` rule is deleted
  (`apps/shop/src/app/catalogue.css`, old lines 191-204). The row is closed.
- The busy state follows Shop's existing pattern in `shop-finish-paying.client.tsx:45-64` (`disabled` + `aria-busy` + label
  swap, kept busy until the Stripe redirect), not the kit `LoadingButton`. That is consistent within Shop; moving pending
  buttons to `LoadingButton` is group 7 PR 5 (CSW-29), so it is not a defect here.
- One accent per product: the button uses the CTA token (ink in light `rgb(0,0,0)`, paper in dark `rgb(246,244,238)`),
  not aubergine. Montserrat/Outfit only: measured Outfit on both buttons, Montserrat on the heading.

## Findings (none block)

1. **Scope overlaps group 4.1 (non-blocking).** `apps/shop/src/app/global-error.tsx:11-15,27-36` now imports the Shop
   stylesheets, the fonts and a client theme effect so the buttons render styled. That works (see below), but it is the
   territory of 4.1 PR 3 (IDS-32, CSW-40), whose recommended fix is the opposite approach: one shared *inline-styled*
   `GlobalErrorPage`, following lax.art. This PR must not be counted as closing IDS-32 or CSW-40, and 4.1 PR 3 will replace
   these imports. Worth one line in the PR body.
2. **Theme flash on the crash page (nit).** The `dark` class is applied in `useLayoutEffect`
   (`global-error.tsx:28-34`), so the server HTML has no `dark` class and a dark-theme visitor gets a light first paint
   before hydration. Acceptable for a crash page that 4.1 will replace.
3. **Orphan modifier (nit).** `.shop-detail__cta--secondary` in `apps/shop/src/app/commerce.css:793` is a modifier of the
   deleted base class and has no users in `apps/shop/src`. It can go with this PR or later.

## Verification (run by the reviewer)

- `@auction/shop` vitest (`--maxWorkers=2`): 130 files, 805 tests pass. `tsc --noEmit`: pass. `biome check`: pass.
- `next build` (shop): pass.
- `lint:ui-guardrails`, `check-client-boundary`: pass.
- Playwright on the real Shop dev server with a temporary, uncommitted route rendering `ShopBasketResumePayment`, and the
  root layout made to throw (temporary, reverted) for the crash page. Light, dark, 375px and 1280px:
  - Resume payment: 44px commerce height, `shop-button--primary`; on click with the server action held, the label is
    "Opening payment…", `disabled` and `aria-busy="true"`. No horizontal scroll at 375px.
  - Crash page: styled heading and both buttons (Try again solid, Return home outline, both 44px), dark theme applied
    from the cookie, no horizontal scroll at 375px.
  - A production `next start` check of the crash page was blocked: the built app needs `LAX_BID_PUBLIC_URL`/`WEB_ORIGIN`
    and answered Next's bare 500 for every route, so global-error in production was not observed.
- Conflicts with the other six PRs in this batch: none (no shared files).
- Tests: the new jsdom test sits at the component layer and covers idle, busy and the error return. Good level.
