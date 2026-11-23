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
