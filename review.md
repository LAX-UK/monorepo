Verdict: FIX FIRST

# Review of PR #1664: fix(web): task page primaries are 44px in the interface face (CSW-25)

Reviewed head `c3b50f71` (base `8b8c310a`; it merges cleanly onto `origin/main` `c57ff8ea`).

## Summary

The design change is right and matches the spec. Phase 4 fix plan, group 7, PR 2 says: "Bid web: task page primary at
`size="lg"`, with no `font-headline` (CSW-25)". Every task page primary I could render is now 44px tall in Outfit
14px/500. Before, it was 60px in Montserrat 16px/600. This holds at 375px and at desktop width, in light and dark. Width,
fill, label colour, radius and shadow are the same as on main. No user of the changed components sits outside a task page.
I found no other `size="xl"` left in `apps/web`.

One thing blocks the merge. The new test imports `axe-core`, but `apps/web/package.json` does not declare it. Because of
that, CI `static-checks` (`pnpm lint:deps`) fails, and so does the required `ci-result` job. The fix is one line.

## Findings

### Blocking

1. **Undeclared dependency `axe-core` turns CI red.**
   `apps/web/src/components/auth/primitives/task-primary-button.test.tsx:10` runs `await import("axe-core")`.
   `apps/web/package.json` lists only `@axe-core/playwright` (line 90). The test passes locally only because pnpm hoists
   `axe-core` from `packages/ui`, `packages/staff-ui` and `packages/marketing-ui`. `scripts/check-undeclared-imports.mjs`
   rejects the import. I reproduced this locally with exit code 1. CI shows the same failure in `static-checks`, so
   `ci-result` fails too. The later static-check steps did not run in CI because of it.
   *Fix:* add `"axe-core": "4.11.4"` to `apps/web` `devDependencies`, with the same pin as the other workspaces, and
   update `pnpm-lock.yaml`. Another option is to drop the axe assertion.

### Non-blocking

2. **The PR changes two surfaces that the CSW-25 row does not name.** These are `/auth/activate`
   (`activate-account-button.tsx:12`) and `/auth/activate/set-password` (through `AuthSubmitButton`, the only caller of
   which is `activate-set-password-form.tsx:58`). Both are task pages in the same sign-up journey, so changing them fits
   the intent of CSW-25 and the "one LAX identity" rule. Design rule 1 asks for every changed surface to be listed with
   before and after screenshots. The PR body should name these two pages, and the shots in this review cover them.
3. **Dropping `shadow-none` is safe.** `PRIMARY_BUTTON` (the `cta` variant, `packages/ui/src/components/ui/button.tsx`)
   already includes `shadow-none`. The measured `box-shadow` is transparent before and after.
4. **The account-suspended layout improves.** "Contact support" (44px) now lines up with "Sign out" (`min-h-11`, 44px).
   Before, the 60px primary sat beside a 44px secondary. The `w-full` width is unchanged, at 387px on desktop, because
   `xl` already set `w-full`.
5. **The resend button keeps the `default` variant.** On `/verify-email`, when a resend email is known, the primary is
   `VerifyPendingActions`' resend `<Button>` (`verify-pending-actions.tsx:35`). It uses the `default` variant (`bg-primary`)
   rather than `cta`, at its natural width. It is already 44px (`lg`) in the interface face, so CSW-25 is met. The variant
   difference belongs to CSW-24 (the default variant becomes `primary`) and is out of scope here.
6. **Small differences from the hosted `.btn` remain.** The hosted button uses 20px side padding, a 21px line height and a
   12px gap (`packages/auth/src/hosted-auth/styles.ts:529-545`). Bid `lg` uses 24px padding, a 20px line height and an 8px
   gap. On a full-width button the height, face, size and weight all match, so nobody would see this.
7. **The tests check classes, not geometry.** They assert `min-h-11` and the absence of `h-[60px]` or `font-headline`. That
   is fine for jsdom. The rendered measurements below confirm the real geometry. The test fails on `origin/main` (3/3) and
   passes on the PR, so it does guard the change.

## Accessibility measurements

I used Playwright with Chromium at `deviceScaleFactor` 2 and read `getComputedStyle` and `getBoundingClientRect` on the
`bg-cta-bg` control in `<main>`. Every page in the table measured the same in light and dark, at both 375x812 and
1280x900.

| Page (state) | Label | Before (main) | After (PR) | Width 375 / desktop (same before and after) |
|---|---|---|---|---|
| `/account-suspended` | Contact support | 60px, Montserrat 16/600, padding 18px 32px | **44px, Outfit 14/500, padding 0 24px** | 327 / 387.11 |
| `/auth/activate?token=…` | Continue | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 |
| `/verify-email` (signed out) | Return to sign in | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 |
| `/verify-email?error=expired` (no email) | Return to sign in | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 |
| `/verify-email` (verified session) | Set up identity verification | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 |
| `/unsubscribe?t=…` (valid preview) | Confirm unsubscribe | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 327 / 480 |
| `/auth/activate/set-password` | Save password | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 |

The other properties match before and after:

- **Radius:** 6px.
- **Light:** fill `rgb(0,0,0)`, label `rgb(242,241,223)`.
- **Dark:** fill `rgb(246,244,238)`, label `rgb(0,0,0)`.
- **Line height:** 24px before, 20px after.

Every target is at least 44px, which meets the owner's rule and WCAG 2.5.8. The new test's axe run on the unsubscribe form
(WCAG 2.0, 2.1 and 2.2 A/AA, with contrast excluded) reports no violations.

## Gates

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile --prefer-offline` | ok |
| `pnpm turbo run build --filter='@auction/web^...'` | ok (33/33) |
| `cd apps/web && npx vitest run src/components/auth "src/app/(task)" src/app/account-suspended "src/app/(marketing)/unsubscribe"` (PR) | 12 files, 48 tests passed |
| The same new test file run against `origin/main` | 3/3 fail, as expected |
| `cd apps/web && pnpm typecheck` (PR) | exit 0 |
| `npx biome check` on the 7 changed files and the `primitives/` folder | clean, 13 files, no fixes |
| `node scripts/check-undeclared-imports.mjs` (PR) | **exit 1: `axe-core` is not declared in `apps/web`** |
| GitHub CI on `c3b50f71` | **`static-checks` failure (`lint:deps`, same cause), so `ci-result` fails.** Everything else passes: web vitest 1–8/8, build, browser-gates, ui-chromium, docker-images, the identity and role contract checks, and the api and shop-api vitest jobs. shop-v1-phase-smoke, account-browser-gates and art-browser-gates were skipped. |

## Screenshots

All shots are in `review-shots/`, at `deviceScaleFactor` 2. Files are named `<page>-<375|desktop>-<light|dark>-<before|after>.png`.
The 375px shots are full page. The desktop shots are 1280x900 viewport captures.

- `account-suspended-*` (8)
- `activate-*` (8)
- `verify-email-signed-out-*` (8)
- `verify-email-expired-*` (8)
- `verify-email-verified-*` (8)
- `unsubscribe-*` (8)
- `set-password-*` (8)

The pages ran under `next dev`, so the Next.js dev badge and the cookie bar show in the corner of the shots.

## Not verified

- **No real API was available.** The pages ran against a small local mock on `:3001`. It answered `/users/me` with 401,
  or with a fake verified client user, `/email/unsubscribe/preview` with a global preview, and `/auth/password-status`
  with `hasPassword: false`. These states were not checked against real data.
- **The unsubscribe success state was not rendered.** This is the "Manage all preferences" link, which needs the
  client-side confirm call. It uses the same `{...TASK_PRIMARY_BUTTON}` as the other buttons, and I checked it only by
  reading the code.
- **Some verify-email branches were not rendered.** These are the "Continue to admin" destination for staff and the
  branches that render `VerifyPendingActions`. The staff destination uses the same button code path as the verified state.
- **Hosted sign-in and LAX Account were not run side by side.** I compared them from source:
  `packages/auth/src/hosted-auth/styles.ts:529-545` and `apps/account/src/components/account-button.tsx:15`.
- **I did not re-run the CI static-check steps after `lint:deps`,** such as `ci:shop-architecture` and
  `turbo typecheck --affected`. I did run the `apps/web` typecheck locally, and it passed.

## Fixes after review

New head: `830a33f4` on `fix/web-task-primary-size`. I pushed two normal commits on top of `c3b50f71`. I didn't rebase or force push.

### 1. Undeclared `axe-core` (blocking): fixed in `21a13c55`

- `apps/web/package.json` `devDependencies` now declares `"axe-core": "4.11.4"`, the same pin as `packages/ui`, `packages/staff-ui` and `packages/marketing-ui`, in alphabetical order.
- `pnpm-lock.yaml` is updated (3 lines in the `apps/web` importer). `pnpm install --frozen-lockfile` is clean.
- `node scripts/check-undeclared-imports.mjs` / `pnpm lint:deps`: **exit 0** ("Undeclared-import check passed").
- I kept the axe assertion rather than dropping it. It's the only a11y check on the new prop set.

### 2. Two surfaces the CSW-25 row doesn't name: kept, and listed in the PR body (`830a33f4`)

I didn't revert `/auth/activate` (`ActivateAccountButton`) or `/auth/activate/set-password` (`AuthSubmitButton`):
- they are task pages on the same sign-up journey, with the same 60px Montserrat defect;
- reverting them would put the 60 → 44 jump back mid-journey, which is the defect CSW-25 fixes.

The PR body now has a section, "Surfaces changed beyond the CSW-25 row (intended)", that names both pages and embeds before and after shots.

I took my own shots under `next dev` (Bid's real CSS) against a local mock API. For `/users/me` it returned a client user, and for `/auth/password-status` it returned `hasPassword: false`. For "before", I swapped `main`'s two component files into the same dev server, then restored them. The tree is clean. Chromium, DPR 2; the cookie bar is dismissed and the Next dev badge hidden.

| Page | Before (main) | After (PR) | Width 375 / 1280 |
|---|---|---|---|
| `/auth/activate?token=…` "Continue" | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 (same) |
| `/auth/activate/set-password` "Save password" | 60px, Montserrat 16/600 | **44px, Outfit 14/500** | 293 / 438 (same) |

All 8 combinations (light/dark × 375/1280) measured the same. The 16 files are committed to the PR in `docs/pr-screenshots/pr-1664/`, named `<page>-<375|1280>-<light|dark>-<before|after>.png`. The 375 shots are full page, and no page scrolls sideways.

### Gates on `830a33f4`

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | ok |
| `cd apps/web && npx vitest run --maxWorkers=2 src/components/auth "src/app/(task)" src/app/account-suspended "src/app/(marketing)/unsubscribe"` | 12 files, 48 tests pass |
| `cd apps/web && tsc --noEmit` | exit 0 |
| `turbo build --filter=@auction/web` (with its dependencies) | 35/35 succeed |
| `biome check` on the changed files and `apps/web/package.json` | clean |
| `lint:deps`, `lint:ui-guardrails`, `lint:test-mocks`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:web-barrel-imports`, `lint:client-boundary` | all pass |

CI on `830a33f4` had not reported when I wrote this. The non-blocking notes 3–7 needed no change.

## Final recheck

Verdict: SHIP

Rechecked head `830a33f4` on `fix/web-task-primary-size`. I did not change the branch. It still merges cleanly onto `origin/main` (`b4a4533e`).

### Blocking finding 1 (undeclared `axe-core`): fixed

- `apps/web/package.json` declares `"axe-core": "4.11.4"` in `devDependencies`, and `pnpm-lock.yaml` has the matching 3-line importer entry. `pnpm install --frozen-lockfile` is clean.
- `pnpm lint:deps` exits 0 locally.
- **GitHub CI on `830a33f4` is green.** `static-checks` and the required `ci-result` pass. So do `build`, `browser-gates`, `account-browser-gates`, web vitest 1–8/8, api and shop-api vitest, ui-chromium, all 5 docker-images jobs, and the identity and role contract checks. `shop-v1-phase-smoke` and `art-browser-gates` were skipped by path filters. Nothing failed or is pending.

### Non-blocking finding 2 (surfaces beyond the CSW-25 row): explicitly listed as intended

- The PR body now has "Surfaces changed beyond the CSW-25 row (intended)", which names `/auth/activate` (`ActivateAccountButton`) and `/auth/activate/set-password` (`AuthSubmitButton`) and gives the reason they were kept.
- The 16 before and after shots are committed in `docs/pr-screenshots/pr-1664/` (light and dark, 375 and 1280). That follows the existing `docs/pr-screenshots/pr-*` convention. I opened `set-password-375-light-after.png`, and it shows the 44px "Save password" button.
- Nit, not blocking: in the PR body, the two `/auth/activate/set-password` table rows are written as broken links (`[](`` … ``)`) rather than `![](…)`, so those four images don't render inline. The `/auth/activate` rows render, and the files themselves are present.

### My own screenshots and measurements

I ran `next start` on my production build of this head, against a local mock API that answers 401. I used Chromium, read `getComputedStyle` and `getBoundingClientRect` on `main .bg-cta-bg`, and checked for sideways scroll.

| Page | Label | Light 375 / 1280 | Dark 375 / 1280 | Width 375 / 1280 |
|---|---|---|---|---|
| `/auth/activate?token=…` | Continue | 44px, Outfit 14/500 | 44px, Outfit 14/500 | 293 / 438 |
| `/account-suspended` | Contact support | 44px, Outfit 14/500 | 44px, Outfit 14/500 | 327 / 387.11 |
| `/verify-email` (signed out) | Return to sign in | 44px, Outfit 14/500 | 44px, Outfit 14/500 | 293 / 438 |

- **Fills and labels:** light is fill `rgb(0,0,0)` with label `rgb(242,241,223)`; dark is fill `rgb(246,244,238)` with label `rgb(0,0,0)`. These match the first review.
- **Sideways scroll:** none at 375 on any page.
- **Visual check:** the 375 dark `/account-suspended` shot shows "Contact support" and "Sign out" at the same height, and the 1280 light `/auth/activate` shot shows a full-width 44px primary.

### Gates on `830a33f4`

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile --prefer-offline` | ok |
| `pnpm turbo run build --filter='@auction/web...'` | 35/35 succeed |
| `cd apps/web && npx tsc --noEmit` | exit 0 |
| `cd apps/web && npx vitest run --maxWorkers=2 src/components/auth "src/app/(task)" src/app/account-suspended "src/app/(marketing)/unsubscribe"` | 12 files, 48 tests pass |
| `biome check` on the 8 changed `apps/web` files | clean |
| `lint:deps`, `lint:ui-guardrails`, `lint:test-mocks`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:web-barrel-imports`, `lint:client-boundary` | all exit 0 |

### Still not verified

These are the same gaps as the first review. I used no real API, I didn't render the unsubscribe success state or the staff and `VerifyPendingActions` branches of verify-email, and I compared hosted sign-in from source only. The change is limited to the button's size, face and weight, so these gaps don't block it.
