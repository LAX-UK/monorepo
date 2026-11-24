Verdict: FIX FIRST

# Review of #1658: feat(ui): a shared Button with no variant is the primary (CSW-24)

Reviewed at `9a1e6a4b` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 7, PR 3, first half, "`@auction/ui`: the Button default variant `primary` (CSW-24)". This is the wave 5 kit PR for group 7. CSW-23 is correctly left out, because it is † and waits for its check on test.
- The change is one line, `defaultVariants.variant: "default"` → `"primary"`, and `variant="default"` keeps the old look. That's the plan's fix.
- **CSW-24 is only half closed.** The audit row names two products:
  - lax.art "Send enquiry" vs "Send application": fixed.
  - Shop `apps/shop/src/components/account/shop-account-shell.tsx:80-87` vs basket "Checkout": **not fixed**. `ShopAccountLinkButton` defaults its own prop to `variant = "default"` and passes it explicitly, so it never reaches the new kit default.
    - The affected pages are `/signed-out` ("Sign in again"), `/sign-in-error` ("Try again"), `/session-expired` and `/account/disabled`. They keep `bg-primary`, a white label and a shadow, while "Checkout" is the cream-on-ink primary.
    - The PR body quotes the Shop half of the row as part of the problem, but it does not fix it or say that it stays open.

## CSW-24: every call site with no variant (checked by script, not by grep)

I parsed every `.tsx` under `apps/` and `packages/` (not tests or stories). I resolved imports of the shared `Button`/`LoadingButton` from:

- `@auction/ui`;
- `@auction/ui/components/button`;
- `@auction/ui/components/loading-button`;
- relative kit paths;
- Account's `account-button` wrapper.

Then I read each JSX opening tag for a `variant` prop. There are **35 production call sites** (plus one test stub, `apps/shop-admin/src/test/radix-stubs.tsx`, not shipped).

**Visible change at each one, measured in Chromium on each app's compiled CSS:**

- light: the label goes from white to cream (`#fff` → `#f2f1df`), the 1–3px shadow goes, and hover and press step through `--color-cta-bg-hover`/`-pressed`;
- dark: no change except the shadow, which is invisible on dark;
- the fill stays ink in Bid, Shop and lax.art, and the focus ring stays ink (`--lax-focus` = `--lax-fg` on Bid);
- the height (44px for `lg`) and the radius (6px) don't change.

This is the change CSW-24 intends: each button now matches the primary beside it.

| App | File:line | Action | Intended by the plan? |
|---|---|---|---|
| lax.art | `apps/art/src/app/art-hub/page.tsx:139` | hub CTA | yes |
| lax.art | `apps/art/src/components/artist-application/application-status-views.tsx:136,165,189` | status CTAs (audit row) | yes |
| lax.art | `apps/art/src/components/artist-application/for-artists-page.tsx:18` | Apply | yes |
| lax.art | `apps/art/src/components/editorial/editorial-block-renderer.tsx:228` | editorial CTA | yes |
| lax.art | `apps/art/src/components/enquiry/art-enquiry-confirmation.tsx:42` | follow-up | yes |
| lax.art | `apps/art/src/components/enquiry/art-enquiry-form.client.tsx:194` | Send enquiry (audit row) | yes |
| lax.art | `apps/art/src/components/enquiry/art-enquiry-sheet.client.tsx:70` | Enquire trigger | yes |
| lax.art | `apps/art/src/components/search/art-search-browse-card.tsx:35` | browse card. Its own cream fill wins, so no change | n/a |
| lax.art | `apps/art/src/components/search/art-search-form.tsx:55` | Search submit | yes |
| Shop | `apps/shop/src/app/artworks/[slug]/error.tsx:15` | Try again. `shopButtonClassName` wins | n/a |
| Bid web | `apps/web/src/app/(task)/onboarding/organisation/step/{connect:111,details:328,documents:191,type:146}` | Continue | yes |
| Bid web | `apps/web/src/components/auth/account-onboarding-form.tsx:152` | submit | yes |
| Bid web | `apps/web/src/components/auth/step-up/setup-password-prompt-dialog.tsx:29`, `step-up-dialog.tsx:24` | step-up actions | yes |
| Bid web | `apps/web/src/components/auth/verify-pending-actions.tsx:35` | Resend | yes |
| Bid web | `apps/web/src/components/exports/export-confirm-sheet.tsx:91` | Start export | yes |
| Bid web | `apps/web/src/components/onboarding/buyer-interests-form.tsx:49` | Continue (own class) | yes |
| Bid web | `apps/web/src/components/onboarding/buyer-onboarding-route-error.tsx:26` | Try again | yes |
| Bid web | `apps/web/src/components/onboarding/recommendation-watchlist-button.tsx:28` | Watch toggle. Its own surface and text classes win, so no change | n/a |
| Bid web | `apps/web/src/components/pwa/ios-install-sheet.tsx:44`, `pwa-install-prompt.tsx:100` | Got it, Install | yes |
| Bid web | `apps/web/src/features/saleroom/components/display/saleroom-display-pairing.tsx:38,49,61` | pairing. Own neutral fill and hover win | n/a |
| Bid web | **`apps/web/src/components/legal-entity/buyer-agents/authorise-buyer-agent-dialog.tsx:351`** (`LoadingButton`) | Authorise / Save | yes, **not listed in the PR** |
| marketing-ui | `packages/marketing-ui/src/marketing-directory.tsx:100` | Search | yes |
| marketing-ui | `packages/marketing-ui/src/marketing-audio-player.tsx:90` | play (icon) | yes |
| ui (kit) | **`packages/ui/src/components/ui/wizard-nav.tsx:102`** | "Next". Reaches the Bid submission wizard (`wizard-footer.tsx`) and the lax.art artist application wizard | yes, **not listed in the PR** |
| ui (kit) | **`packages/ui/src/components/ui/date-time-picker.tsx:122`** | "Done" in the picker. Reaches Bid `rhf-date-time-picker` | yes, **not listed in the PR** |
| ui (kit) | `packages/ui/src/components/ui/loading-button.tsx:25` | passes through to every `LoadingButton` without a variant (see above) | yes |

- **LAX Account: none.** All 44 imports of `account-button` pass a variant, so nothing turns teal. That's correct for the one-accent rule.
- **Admins:** no use of the shared `Button` without a variant.

None of the 35 changes is unintended. Every one is a primary action, or overrides its own fill. But the PR's list (31) leaves out the four kit and wrapper sites in bold above. The plan's rule 1 asks for every surface to be listed.

## Must fix

1. Close the Shop half of CSW-24. Make `ShopAccountLinkButton` default to `variant = "primary"`, or drop its default so the kit default applies. Then confirm that `/signed-out`, `/sign-in-error`, `/session-expired` and `/account/disabled` match "Checkout". If this is held back on purpose, say in the PR that CSW-24 stays open for Shop, and why.
2. Add the missing call sites to the PR body:
   - `wizard-nav` "Next" (Bid submission wizard, lax.art application wizard);
   - `date-time-picker` "Done";
   - the buyer-agent `LoadingButton`;
   - the `LoadingButton` pass-through.

   Add screenshots of the two wizards, because they're high-traffic.

## Should fix

- `apps/web/src/components/kyc/kyc-verification-launcher.tsx:45` and `apps/web/src/components/exports/export-button.tsx` default to or allow `"default"` explicitly. Under the new contract ("default is the older look, kept for pages that name it"), check whether each of these is meant to be the old look or is just a leftover. That belongs in a later group 7 PR, not this one.

## Visual check (done myself)

- I rendered the real shared `Button` from `main` and from this branch with lax.art's compiled Tailwind CSS, in light and dark, at 375px and 1280px, next to `variant="cta"`, disabled and `secondaryOutline`.
- Computed values for the untyped button:
  - light: `rgb(0,0,0)` fill, label `rgb(255,255,255)` → `rgb(242,241,223)`, shadow `0 1px 3px` → none;
  - dark: `rgb(246,244,238)` fill, `rgb(0,0,0)` label, no change.
- Height 44px and radius 6px, unchanged.
- After the change, the untyped button is pixel-identical to the `cta` button beside it.

## Tests and gates run

- `packages/ui`: `vitest --maxWorkers=2`, 861 tests pass. `tsc` passes.
- Full `vitest --maxWorkers=2`:
  - `apps/art`: 869 tests;
  - `apps/shop`: 803 tests;
  - `packages/marketing-ui`: 771 tests.
- `apps/web` areas with untyped buttons (auth, exports, pwa, onboarding, `(task)`, saleroom, legal-entity, submission-wizard): 278 tests. All pass.
- `apps/art` `next build` passes.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.

## Clean code

The change is minimal, and the documentation on `default` explains the contract. The tests assert both the new default and that the named old look is kept. Good.

## Conflicts and merge order

- There are no textual conflicts with #1657, #1659, #1660, #1661, #1662 or #1663.
- Semantically, the untyped button in #1663's `recommendation-watchlist-button` overrides its own fill and text, so the two don't interact.
- Merge after the fixes. It's best kept as the first PR of group 7, before any CSW-23 or CSW-26 work.

## Wave 4/5 set: conflicts and merge order (#1657–#1663)

- **Textual conflicts:** none. Every pair of the seven branches merges cleanly with `git merge-tree`, and each applies cleanly on `main` `1edf444b`.
- **Shared files:** #1657 and #1661 both add `axe-core` and edit `pnpm-lock.yaml`. They merge cleanly today. If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- **Semantic overlap:**
  - #1658 changes the untyped button in `recommendation-watchlist-button.tsx`, which #1663 renames. Its own classes win, so the two don't interact.
  - #1662 and #1659 both touch `@auction/ui`, but in different components.
- **Suggested order:**
  1. #1659 (SHIP);
  2. #1660 (after its two fixes);
  3. #1658 (after its fixes, as group 7's kit PR);
  4. #1662 (after its fixes);
  5. #1661 (SHIP);
  6. #1657 (after its fix);
  7. #1663 (after its fixes, with the e2e updates in the same PR).

  Kit PRs go first, then adoption. Within the wave, any order is safe.

## Screenshots

In `review-shots/`: before (`main`) and after (this PR), light and dark, 375px and 1280px. Files starting `touch-` were captured with touch emulation.
