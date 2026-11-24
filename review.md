Verdict: SHIP

# Review of PR #1675: Bid's onboarding headings and labels are sentence case, with no wide tracking (TCM-14)

Reviewed head: branch `fix/web-sentence-case-onboarding` at `e143e9080`, against `origin/main` at `1df7caeb0`.

## Plan and audit match

- This is plan 3.3, PR 1: "remove `uppercase` and wide tracking, one component family per PR". This is the Bid onboarding slice. It closes the TCM-14 and CSW-108 locations the audit names: `onboarding/identity/page.tsx:77` and `org-onboarding-shell.tsx:98`.
- Only `uppercase` and the caps tracking are removed. Size, weight and colour are left for 3.3 PR 3 (weights) and PR 4 (the 11px step heading), as the plan orders. This keeps the change narrow, per design rule 1.
- The featured-lot pill's `normal-case tracking-normal` only cancelled the old caps, so removing it is right.
- No copy changes are needed, since the strings were already sentence case. `LabelCaps` ("Identity verification", "Organisation onboarding") already renders without caps in `@auction/ui`, so nothing on these pages still shows capitals.
- A grep of `app/(task)/onboarding`, `components/onboarding` and `components/kyc` on the PR head finds no `uppercase`, `tracking-wide*` or positive em tracking left.

## Blocking

None.

## Should fix (here or as a named follow-up)

1. **The `label-case` rule now exists twice.** `apps/web/src/test/label-case.ts` repeats the regex in `@auction/ui`'s `src/test/label-case.ts` (#1669, #1671). Once 3.3 PR 1 is finished and `marketing-sentence-case.css` is deleted, the rule should live in one place: either a lint in `scripts/` (like `lint:compositor`) that covers `packages/ui` and `apps/web`, or one helper both import. That also prevents regressions in files outside the hand-picked source lists. Name it as the closing step of 3.3 PR 1.
2. The org sidebar step headings stay at `text-[11px] font-bold`. That's correct for this PR's scope, but it's the TCM-13 and TCM-15 row. Make sure 3.3 PRs 3 and 4 list `org-onboarding-sidebar.tsx`.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2 src/components/onboarding src/components/kyc src/app/(task)/onboarding`: 12 files, 59 tests pass. `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 8 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Screenshots (independent)

I rendered the real `BuyerOnboardingShell`, `IdentityOnboardingShell` (verify step) and `OrgOnboardingSidebar` (on Details) with Bid's `globals.css` (compiled with Tailwind 4) and the self-hosted Montserrat and Outfit. I shot them in Chromium at 375px and 1280px, light and dark. The screenshots aren't committed.

- "Recommended lots" is on one line at 375px. "One step from verified" is in Montserrat, on two lines. "What you'll need" and the step headings read as written. The active step card, the progress bar and the bullets are unchanged.
- Light and dark both read cleanly. There's no accent colour change. Fonts are Outfit and Montserrat only. No horizontal overflow at 375px (0px).

## Overlap with open PRs (#1657 to #1682)

- `apps/web/src/test/label-case.ts` is also added by #1673, #1678 and #1681. All four copies are byte-identical (same SHA-1), so git merges the add/add cleanly in any order. There's no other shared file.
