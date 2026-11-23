Verdict: FIX FIRST

# Review of PR #1608: RouteErrorState, one could-not-load title, and a capital in AccessDeniedState

Reviewed head `7dfdcc1e` against `origin/main` (`2bea18bc`).
Spec: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, section 1.3, PR item 1. Findings STF-10, STF-11 and STF-12 in `staff-admins.md`.

One small bug blocks: the `report` hook fires again on every re-render when the caller passes an inline function. The rest is right and can ship once that is fixed.

## Checks run

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Pass |
| staff-ui `vitest run --maxWorkers=2` | Pass: 89 files, 734 tests |
| staff-ui `tsc --noEmit` | Pass |
| staff-ui build (`turbo run build --filter=@auction/staff-ui...`) | Pass |
| Biome on the 8 changed source files | Pass, no warnings |
| Biome on the whole repo | Pass. 3 warnings, all in `changes-table.contrast.test.ts`, which this PR does not touch |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template` | Pass |
| `lint:client-boundary`, `lint:deps`, `lint:web-barrel-imports`, `lint:client-copy`, `lint:brand-name`, `lint:test-mocks` | Pass |
| LAX Admin (`apps/shop-admin`) `tsc --noEmit` | Pass |
| LAX Admin full `vitest run --maxWorkers=2` | Pass: 182 files, 1983 tests |
| LAX Admin `next build` | Pass |
| Bid admin (`apps/web`) `tsc --noEmit` | Pass |
| Bid admin (`apps/web`) full `vitest run --maxWorkers=2` | Pass: 1574 files, 10532 tests, 10 skipped. One unrelated timeout (`saleroom-day-gallery.test.tsx`, a public page) happened while `next build` ran at the same time. It passes when re-run alone (12/12) |
| Bid admin (`apps/web`) `next build` | Not run. The full web build does not fit in this sandbox's memory alongside the test run. `tsc` and the tests cover the change, which adds exports and copy only |
| Probe test: inline `report` callback and 2 re-renders | Fails the contract: `report` called 3 times. The probe was not committed |
| Playwright captures, light and dark, at 1280px and 375px | Done, see below |

### Browser captures

These were rendered from a temporary harness that was not committed. It used the built kit and the LAX Admin theme stack: `lax-system.css`, `lax-theme.css` and `staff-ui/theme.css`.

- `RouteErrorState` with a label, without a label, and with a long label plus a long development message. All three render the kit `ErrorState`, with the same drawing, type and buttons as before. Nothing new was drawn.
- `AccessDeniedState` with `resource="enquiries"` and three roles. It reads "Enquiries is open to the Sales, Operations and Catalogue manager roles."
- `ListPage` with `error` and no title. It reads "Payments could not load" inside the list frame, and the search stays in place.
- No horizontal scroll at 375px, except in one case: a development `description` that contains one very long unbroken token. See non-blocking finding 1.
- Contrast: the title is `#181a1a` on `#f7f7f6` in light and `#ededeb` on `#111313` in dark. The muted sentence is `#5b5e5e` on `#f7f7f6`, about 6.3:1, and `#a4a7a7` on `#111313`, about 8:1. Both pass AA.
- Focus: Tab reaches "Back to overview", then "Try again". The ring is a solid 2px outline in the ink colour, visible in both themes.

## What is right

- The scope matches plan PR 1 exactly. It adds the kit `RouteErrorState`, capitalises the start of the `AccessDeniedState` sentence, and changes the default `ListPage` error title to "X could not load". It makes no app changes, which belong to plan PRs 2 to 6.
- One wording comes from one helper: `loadFailedTitle(label)`, used by both `RouteErrorState` and `ListPage`. This answers STF-11's "one verb".
- STF-10 is met. The title is the nav label. "Try again" is the primary action and comes last. "Back to overview" is there, and so is a `report` hook. The way back is a real link (`StaffButtonLink`) and accepts the app's `Link`.
- It reuses the kit. `RouteErrorState` composes `ErrorState`, `StaffButton` and `StaffButtonLink`. No new tokens, styles or colours.
- The Next.js contract holds. It takes `error` and `reset`, calls `reset()` without passing the click event, and never shows `digest` or the raw message unless the app passes it in through `description`.
- a11y: `role="alert"` comes from `ErrorState`. The heading defaults to `h1`, which is right because the staff shell renders no `h1` of its own and an `error.tsx` replaces the page header. `headingLevel` can be lowered. axe runs clean in the new tests.
- The package export, README and `staff-design-standard.md` (TBL-11) are all updated.
- Tests cover the title, the fallback title, button order, retry, the app link, the heading level, the description override, axe, and the capital for a lower-case resource.
- No regressions. Nothing in either app asserts the old default "did not load" from the kit. The app titles that still say "did not load" are passed in explicitly, so they are unchanged and stay for plan PR 5.

## Blocking findings

1. **`report` fires on every re-render when the callback is not stable.**
   `packages/staff-ui/src/display/route-error-state.tsx:52-54`:
   ```tsx
   useEffect(() => {
     report?.(error);
   }, [error, report]);
   ```
   The JSDoc says "once per error", and the README says the hook reports the error. But `report` is in the dependency list. A route that writes `report={(e) => captureException(e)}` sends a new Sentry event each time the boundary re-renders, for example when the layout above it re-renders. My probe called it 3 times for 1 error over 2 re-renders. The existing test passes only because it reuses one `vi.fn()`. Bid's current hook, `useReportRouteError`, depends on `[error]` only. Plan PR 5 moves every Bid `error.tsx` onto this, so the risk is real.
   **Fix:** keep the latest callback in a ref and key the effect on `error` only:
   ```tsx
   const reportRef = useRef(report);
   reportRef.current = report;
   useEffect(() => {
     reportRef.current?.(error);
   }, [error]);
   ```
   (or `useEffectEvent`, which the repo's React 19.2 exports). Change the test to pass a new inline arrow on each `rerender` and expect one call.

## Non-blocking findings

1. **A long development message can scroll the page sideways at 375px.** The `description` prop says it is for "the error message in development". A stack-trace token with no break points overflowed to 465px wide in the capture. Fix it in `RouteErrorState` only, without changing the shared frame. Wrap a passed `description` in `<span className="[overflow-wrap:anywhere]">`, or document that callers should do so.
2. **The plan text and STF-10 disagree on button order.** Plan section 1.3 says "'Try again' as the primary action, then 'Back to overview'". STF-10 says "'Try again' primary and last". The PR follows STF-10 and the kit's rule that the primary action comes last, which is right. It is worth a one-word fix to the plan so later PRs do not reverse it.
3. **The plan says "No visible change until used, apart from the capital".** The default list title also changes for every `ListPage` that passes `error` without a `title`, from "X did not load" to "X could not load". That change is intended (plan item 1 names it), but say so in the PR description so reviewers of Bid and LAX lists expect it.
4. **`sentenceStart` only uppercases the first character.** That is enough for nav labels. A resource that starts with a deliberate lower case, such as "eBay listings", would read "EBay listings". No current caller does this, so a note in the JSDoc is enough.
5. **Exported names.** `ROUTE_ERROR_COPY` is exported from the package root. Apps should never need it except in tests, which is fine. Consider leaving it out of the public API to keep the surface small.

## Fixes after review

Commit `c55e485d` on `fix/staff-ui-route-error-state`.

### Blocking

1. **`report` fired on every re-render with an inline callback.** Fixed in `packages/staff-ui/src/display/route-error-state.tsx`.
   - The latest `report` is kept in a ref, updated in an effect.
   - The report effect depends on `[error]` only.
   - A second ref keeps the last error reported, so each error identity is reported once, even when React runs the effect twice in development.
   - New test: "reports once when the caller passes a new inline function on every render". It passes a new arrow on each `rerender`. It expects one call for the first error after 2 re-renders, then one call for a new error, through the latest callback. The test fails against the old hook ("1 failed") and passes with the fix.

### Non-blocking

1. **A long development message could scroll the page sideways.** Fixed in `RouteErrorState` only. The description is wrapped in `<span className="[overflow-wrap:anywhere]">`, and the shared `ErrorState` frame is unchanged. A test checks the class on a 300-character token. I did not take a new 375 px capture.
2. **The plan and STF-10 disagreed on button order.** Fixed. `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §1.3 now reads "Back to overview", then "Try again" as the primary action, last.
3. **The PR description should mention the `ListPage` default title change.** Not done. This run does not edit PR text, so it is left for the author.
4. **`sentenceStart` uppercases only the first character.** Fixed with a JSDoc note: it changes only the first character, so callers pass a name like "eBay listings" already as it should read.
5. **`ROUTE_ERROR_COPY` was exported from the package root.** Fixed: the root now exports `RouteErrorState` only. The test imports the copy from the module file. A repo-wide search found no other users.

### Checks (head `c55e485d`)

| Check | Result |
|---|---|
| staff-ui `vitest run --maxWorkers=2` | Pass: 89 files, 736 tests |
| staff-ui `tsc --noEmit` | Pass |
| `turbo run build --filter=@auction/staff-ui...` | Pass (4 tasks) |
| Biome on `packages/staff-ui` and `docs` | Pass. The same 3 warnings as before, in `changes-table.contrast.test.ts` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:deps`, `lint:web-barrel-imports` | Pass |
| LAX Admin `tsc` | Not rerun. This worktree only built staff-ui and its dependencies, so the run failed on unbuilt workspace packages. Nothing outside staff-ui imported `ROUTE_ERROR_COPY`. |

## Final recheck

Verdict: SHIP

I rechecked head `c55e485d` of `fix/staff-ui-route-error-state` on 2026-11-23. I did not change the PR branch.

### The blocking finding is fixed

- `report` no longer fires again on a re-render with an inline callback. In
  `packages/staff-ui/src/display/route-error-state.tsx`, the latest callback is kept in `reportRef`, which an
  effect with no dependency list updates. The report effect depends on `[error]` only, and `reportedRef` skips an
  error that has already been reported. Effects run in the order they are declared, so a new error reaches the
  newest callback.
- The test "reports once when the caller passes a new inline function on every render" passes a new arrow on each
  `rerender`. It expects one call for the first error after two re-renders, then one call for a new error.
- I checked that the test catches the bug. With the old hook (`useEffect(() => report?.(error), [error, report])`)
  restored locally, that test fails and the other 8 pass. I then restored the file, and the worktree was clean.

### The non-blocking fixes

- A long description wraps (`[overflow-wrap:anywhere]` on a span inside `RouteErrorState` only), and a test covers
  it. The shared `ErrorState` is unchanged.
- The plan's §1.3 now gives the button order as "Back to overview", then "Try again" last. This matches STF-10.
- `sentenceStart` has the JSDoc note, and `ROUTE_ERROR_COPY` is gone from the package root. No app imports it.
- Still open: the PR description does not yet mention that `ListPage`'s default error title changes from "did not
  load" to "could not load" (item 3). This is text for the author to add, and it does not block.

### Checks (head `c55e485d`)

| Check | Result |
|---|---|
| CI on `c55e485d` | All green: `ci-result`, `test`, `build`, `static-checks`, `build-packages`, `browser-gates`, `ui-chromium`, web vitest 1-8/8, api and shop-api vitest shards. The rest are skipped by path |
| staff-ui `vitest run --maxWorkers=2` | Pass: 89 files, 736 tests |
| staff-ui `tsc --noEmit` | Pass |
| `turbo run build --filter=@auction/staff-ui --force` | Pass (4 tasks, not cached) |
| Biome on `packages/staff-ui` | Pass. Only the 3 existing warnings in `changes-table.contrast.test.ts` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:datetime`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:web-barrel-imports`, `lint:test-mocks` | All exit 0 |
| Mutation check: the old hook against the new test | The new test fails, as it should |

## Conflict resolution

After #1612 (formatStaffMoneyRange, status tones, formatStaffRoles) and #1613 (StaffButton `edits`, FormPage access,
NeedsWiderScreen) merged, the PR conflicted with `main`. `origin/main` (`60b71335`) was merged into
`fix/staff-ui-route-error-state` as `f744f7b5`, a normal merge commit with no rebase and no force push.

| File | How it was resolved |
|---|---|
| `packages/staff-ui/README.md` | The only textual conflict. Both sides added bullets after the "Parts" line. Kept both: the PR's `RouteErrorState` bullet first, next to `AccessDeniedState` in Parts, then main's `FormPage` access/`edits` and `NeedsWiderScreen` bullets. No wording changed on either side |
| `packages/staff-ui/src/index.ts` | Merged automatically with no conflict. Checked by hand: the PR's `loadFailedTitle`, `RouteErrorState` and `RouteErrorStateProps` exports sit beside main's `formatStaffMoneyRange`, `formatStaffRoles`, `STAFF_STATUS_TONES`/`staffStatusTone`, `DetailPageReference`, `NeedsWiderScreen`/`NEEDS_WIDER_SCREEN_MIN_PX` and `STAFF_STEP_UP_FAILED`/`StepUpNotice` exports. Nothing was dropped or duplicated |
| `docs/design/staff-design-standard.md` | Merged automatically with no conflict. The PR's TBL-11 kit sentence (`loadFailedTitle`, `RouteErrorState`) is still there next to main's changes |

No test files conflicted. Both PRs' tests are on the merged branch.

### Checks (merge `f744f7b5`)

| Check | Result |
|---|---|
| `turbo run build --filter=@auction/staff-ui...` | Pass (4 tasks) |
| staff-ui `vitest run --maxWorkers=2` | Pass: 91 files, 784 tests (was 89/736 before the merge; the new ones come from #1612 and #1613) |
| staff-ui `tsc --noEmit` | Pass |
| shop-admin and web `typecheck` (turbo, with dependencies) | Pass (37 tasks) |
| Biome on `packages/staff-ui` | Pass. Only the same 3 existing warnings in `changes-table.contrast.test.ts` |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:client-boundary`, `lint:datetime`, `lint:brand-name`, `lint:web-guardrails`, `lint:deps`, `lint:web-barrel-imports`, `lint:test-mocks` | All exit 0 |

**Verdict still holds: SHIP.** The merge added nothing to the PR's own behaviour. The one open item is unchanged:
the PR description should mention the `ListPage` default title change, and it does not block.
