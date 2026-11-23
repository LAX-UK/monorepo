Verdict: SHIP

# Review: PR #1620, refunds and editors ask to confirm it's you with the kit step-up (STF-3, STF-4)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.1 (Step-up and confirmations), PR 3. It builds on the kit PR #1607.
- Audit rows: STF-3, and STF-4 † (`docs/design/ux-audit-2026-11-18/staff-admins.md:48-49`). The plan's "Verify on test" table (`phase-4-fix-plan.md:974`) keeps STF-4 open until the LAX re-auth path is checked.
- Design: `docs/design/staff-design-standard.md` FBK-7 (step-up, lines 1020-1046) and FRM-12 (confirm levels, lines 872-889). The kit component is `packages/staff-ui/src/panels/step-up.tsx`.
- Head reviewed: `a64577c7` on `fix/lax-admin-refund-step-up`. Base: `main` @ `94d7865b` (merge base `58fb1d22`).
- I reviewed this independently. I ran every gate myself and took my own screenshots. Nothing on the PR branch was changed, and nothing was pushed or posted.
- Scope: 16 files, all in `apps/shop-admin`, +359/−313. The PR changes no server code. "Editors" in STF-4 means the six content editors (merchandise, editorial, home placements, featured list, home cover, import artwork). It does not mean editor or staff role management: LAX Admin has none. `app/(staff)/staff/page.tsx:20-21` says roles are managed in Bid admin.

## Findings

1. **Blocker: "Sign in again" cannot produce the fresh sign-in the server asks for, so the new dialog sends staff round in a loop.** This is where the PR and the plan's STF-4 † meet. The server check is correct (see 3 and 4). The way back through sign-in is not.
   - Every "Sign in again" in this PR goes to `signInAgainHref(pathname)`, which is `/api/auth/login?returnTo=…` (`use-admin-mutation.ts:10-12`). That covers the step-up dialog from `use-admin-action.client.tsx:17-19` and `ActionFailureNotice` at `action-failure-notice.client.tsx:25`.
   - `app/api/auth/login/route.ts:11-14` calls `startStaffLogin` with no `prompt`, and `start-staff-login.ts:31` adds `prompt` only when it is given. So the authorize request has no `prompt=login` and no `max_age`.
   - The staff member already holds a live Identity session, up to 24 hours long (`apps/auth/src/services/session-lifetime-policy.ts:22`). Identity therefore answers silently, with no password and no code. The new ID token's `auth_time` is that session's creation time (`apps/auth/src/services/oidc-session-claims.ts:37`), so it is just as old as before.
   - The staff member comes back to the page, repeats the refund, and gets `step_up_required` again: the same dialog with the same wording. The FBK-7 loop guard is not used. The kit's `useStaffStepUp({ alreadyReauthenticated })` (`step-up.tsx:160-172`) exists for exactly this, to show `STAFF_STEP_UP_FAILED` ("We could not confirm your sign-in. Sign out, sign back in…") instead of sending them round again. In the harness, the "expired again" attempt shows the same prompt with 0 alerts (capture 05).
   - The result is fail-closed, not a bypass: the money stays put. But the only way to refund after the first 15 minutes of an Identity session is to sign out completely, which the UI never says.
   - Bid does this correctly:
     - `intent=reauth` maps to `prompt: "login"` (`apps/web/src/lib/bff/auth-entry-intent.server.ts:45-48`).
     - Its callback checks `requireRecentAuthentication` on reauth (`apps/web/src/app/api/auth/callback/lax-bid-web/route.ts:138`).
     - Decision D27 (`docs/architecture/02-decisions.md:514`) names `prompt=login` as the step-up mechanism.
     - LAX's own `switch-account` route already passes `prompt: "login"` (`switch-account/route.ts:32`).
   - This predates the PR: Refund outside LAX and Mark payout paid already used the same href. But this PR moves two more money actions (Refund, Retry refund) and six editors onto that path, and it is the plan item that adopts the kit `useStaffStepUp`. So this is the PR that should close it, or STF-3 and STF-4 can't honestly be closed.
   - Fix, small:
     - `signInAgainHref` adds `reauth=1`.
     - `/api/auth/login` passes `prompt: "login"` (optionally `max_age=0`) when it sees that flag.
     - `useAdminAction` and `ActionFailureNotice` pass `alreadyReauthenticated`, using a sessionStorage stamp set just before the redirect, like Bid's `REAUTH_LOOP_GUARD_KEY` (`apps/web/src/lib/auth/step-up/use-step-up-coordinator.ts:6-52`).
     - Add a route test: `GET /api/auth/login?reauth=1&returnTo=/orders/x` gives a 302 whose `Location` has `prompt=login`. Optionally, the callback should refuse a reauth whose `auth_time` is still stale.

2. **Not blocking: the PR body says staff "no longer leave the page and lose what they typed". That holds only for Cancel.**
   - "Sign in again" is a full navigation, measured in the harness: `http://localhost:5620/api/auth/login?returnTo=%2Forders%2Fo-1042`. The refund amount, reason and note are gone when the staff member returns, and the dialog is closed.
   - That matches the kit note in FBK-7 ("the original action does not resume by itself, so they repeat it"). Please reword the PR body.
   - `returnTo` is the pathname only, so any query string (tab, filters) is dropped. This is a nit.

3. **Verified: the refund step-up is enforced server-side, twice, from a server-trusted `auth_time`.**
   - shop-api checks it in `routes/admin/v1/operations.routes.ts`:
     - `POST /admin/v1/refunds`: `requireShopStaffCapability(refund.write)`, then `requireRecentAuthentication`, at lines 237-238.
     - `POST /admin/v1/refunds/retry`: the same, at lines 280-281.
   - `requireRecentAuthentication` (`plugins/shop-admin-auth.ts:178-197`) reads `authTime` from the verified bearer token. The token is checked against the Identity JWKS, issuer and audience `lax-shop-api` (lines 75-104), so the time is never taken from the request.
   - The LAX Admin BFF checks the same list first. `forward-admin-request.ts:62-67` runs when `isStepUpPath` matches `SHOP_ADMIN_STEP_UP_PATHS` (`packages/shop-contracts/src/staff-step-up.ts:17-36`, which includes `/admin/v1/refunds` and everything below it). It uses `session.authTime` from the server-side session store, keyed by the httpOnly session cookie.
   - A guard test (`step-up-paths.guard.test.ts:47`) keeps the shop-api routes and that list in step.
   - Refresh keeps the original sign-in time:
     - `refreshed-id-token.service.ts:67-80` copies `auth_time`.
     - The token exchange to the shop-api token carries `auth_time` from the verified ID token (`apps/auth/src/infrastructure/token-exchange-adapters.ts:124-145`).
     - So automatic session renewal does not refresh the step-up.
   - Binding: `auth_time` sits in a token signed by Identity for this subject and `sid`. Another user's or another session's step-up can't be replayed.

4. **Verified, with my own test: a direct API call without a fresh sign-in is refused, and the refusal fails closed and leaks nothing.**
   - I wrote a temporary shop-api route test, `zz-review1620-stepup.test.ts`, and deleted it after the run. A copy is in the scratchpad. It sends finance-role tokens straight to both routes. A spy on the handler confirms that nothing ran on a refusal. Results, 14 of 14 as expected:

     | `auth_time` on the token | `/refunds` | `/refunds/retry` | Handler called |
     |---|---|---|---|
     | missing | 403 `shop.step_up_required` | 403 | no |
     | now − 901 s | 403 | 403 | no |
     | now + 30 s (future) | 403 | 403 | no |
     | `"abc"` | 403 | 403 | no |
     | `0` | 403 | 403 | no |
     | now − 60 s | **200** | **200** | once |

   - The client also sent `auth_time: now` in the body and an `x-auth-time: now` header. Both were ignored.
   - A trailing slash or query variant (`/refunds/?x=1`) is a 404 from Fastify, with no handler run.
   - The error body is `{code, message: "Recent authentication is required for this action", requestId}`, with no token or claim detail.
   - Existing committed coverage:
     - `admin-auth.routes.test.ts:152-203` covers stale on both routes.
     - `admin-proxy-policy.test.ts:53-55` flags both BFF paths.
     - `forward-admin-mutation.test.ts:56` maps the BFF rejection to `step_up_required`.
   - The PR adds no server tests, which is fine because it changes no server code.

5. **Verified: I found no unguarded sibling path that moves refund money.**
   - Everything that calls `deps.requestRefund` or `deps.retryRefund` in `apps/shop-api/src` is listed below:
     - the two routes above
     - `POST /cancellations` (it refunds; step-up at line 205)
     - `POST /refunds/settled-outside` (step-up at line 340)
     - the demo seed
     - `scripts/shop-ops.ts:140-160`
   - `shop-ops.ts` is a host-only operator CLI. It is off unless `SHOP_OPS_FINANCE_CLI_ENABLED`, and it needs `--confirm`, a capability check and a separate approver.
   - `POST /returns/:id/receive` does not refund: `advance-return.handler.ts` has no refund call.
   - Shop-api has no v2 or GraphQL admin surface.
   - The customer `/v1/orders` refund paths are the customer's own cancellations, which is out of scope.
   - Editors' save routes (editorial, home features and cover, merchandise, import) are not on the step-up list, by design. There, `step_up_required` only comes from the BFF mapping an `IdentityRejected` (a session that can't be renewed) at `forward-admin-mutation.ts:91-96`. That is pre-existing, and it is why editors show a step-up notice for what is really a lapsed session. It's worth a later wording look, but it is not a gap.
   - Bid admin's role changes are behind its own `dangerous-staff-action-gate.ts`, which is out of scope.

6. **Not blocking (pre-existing): refusals are logged but not audited.**
   - A granted refund or retry writes an audit row with the actor, plus a `shop.refund.requested` event: `request-refund.handler.ts:174-193` and `retry-refund.handler.ts:111`.
   - A step-up refusal is only a `warn` log line, `shop_api_client_error` with code and status (`plugins/error-handler.ts:30-33`). It carries no subject and no audit row.
   - The re-sign-in itself is Identity's session record.
   - FBK-7 doesn't ask for refusal auditing, so this is not a blocker. A later PR could add the subject to that log line.

7. **Verified: the recency window is 900 s and matches FBK-7.**
   - It is `STAFF_STEP_UP_MAX_AGE_SECONDS` in `packages/identity-contracts/src/staff-step-up.ts:13`. shop-api reads it through `SHOP_ADMIN_FINANCE_MAX_AUTH_AGE_SECONDS` (`env.ts:342-347`, clamped to 60–86,400). The BFF reads it through `SHOP_ADMIN_STEP_UP_MAX_AGE_SECONDS`.
   - It counts from sign-in, not a sliding window, which is stricter than FBK-7's wording.
   - Clock skew: both checks refuse any `auth_time` even 1 s in the future (`isRecentStaffAuthentication`, `assertRecentAuthentication`). That fails closed. If Identity's clock runs ahead of shop-api's, a fresh sign-in is refused for the length of the skew. A 30–60 s leeway on the future side would be kinder and still safe. Nit, pre-existing.

8. **Verified: no open redirect or CSRF in the return path.**
   - `returnTo` goes through `safeReturnTo` → `safeRelativeReturnPath` (`packages/identity-rp/src/safe-return-path.ts:7-21`). That rejects `//`, `\`, control characters and anything off-origin. It is stored in the httpOnly pending cookie, not echoed from the callback.
   - The GET to `/api/auth/login` only starts a PKCE and `state` flow.
   - Server-action mutations keep the BFF's origin and CSRF check (`forward-admin-request.ts:33-40`).
   - Rate limiting on the confirm happens on the hosted Identity sign-in page (`apps/auth/src/middleware/auth-rate-limit.ts`). LAX has no confirm form of its own.

9. **Verified: the UI matches the plan and the kit, with no new visual design.**
   - RefundDialog and Retry refund run on `useAdminAction` with `stepUpAction`, and LAX's own step-up dialog state is deleted, as group 1.1 asks.
   - Retry refund has a level-1 `ConfirmActionDialog`:
     - The title asks a question ("Retry refund of £40.00?").
     - The button repeats the verb and amount.
     - Cancel takes focus first (FRM-12).
   - The idempotency key is kept across a failed retry, so a second try reuses it.
   - `StaffMutationError` is deleted. It had no other users.
   - The six editors render one `ActionFailureNotice`, which is the kit `StepUpNotice` or a danger `Notice`. The two hard-coded `returnTo` values (`/editorial/featured`) now use the current page.
   - The diff adds no `@auction/ui` import to `apps/shop-admin`. Every new import is `@auction/staff-ui`.

10. **Verified: accessibility, measured in the harness.**
    - The step-up dialog's accessible name is "Confirm it’s you", with `aria-describedby` set.
    - Focus opens on Cancel. Tab cycles only between "Sign in again" and Cancel (5 presses).
    - Escape closes only the step-up. The refund dialog stays, with the amount still 420.00, and focus returns to "Refund £420.00". For Retry, focus returns to the confirm's "Retry refund of £40.00".
    - Failures are `role="alert"` Notices inside the dialog. `StepUpNotice` is also `role="alert"`.
    - Nit: the Retry trigger's `aria-label` and the confirm button share the name "Retry refund of £40.00". The visible text "Retry refund" is contained in the label, so label-in-name passes. Radix hides the trigger while the confirm is open.

11. **Nit: clean code.**
    - In `use-admin-action.client.tsx:29-35`, `failure` is a `let` written inside the callback and read after `await`. That's correct, but `mutation.run` could return the failed result, or `useAdminMutation` could expose `lastFailureKind`, which would remove the side channel.
    - `ActionFailureNotice` drops `failure.text` for step-ups. That is deliberate, and the PR says so.
    - Otherwise the PR is SOLID: one small presentational component, one URL helper, and a hook that now delegates to the kit.

## Gates I ran on `a64577c7`

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Pass |
| `apps/shop-admin` `vitest run --maxWorkers=2` | 184 files, 1,993 tests pass |
| `apps/shop-admin` `tsc --noEmit` | Pass |
| `apps/shop-admin` `next build` | Pass |
| shop-api route test (mine, temporary) | 14/14, see finding 4 |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:datetime`, `lint:brand-name` | All pass |
| `biome check` on the 15 added or changed files | No errors |
| CI on the head commit | 33 checks pass, including `ci-result`, `test`, `build`, `static-checks`, `shop-api vitest` 1–4 and `identity boundary conformance`. 4 are skipped. `browser-gates` was still in progress when I checked. |

shop-api and packages are untouched, so I did not run their full suites. CI ran them green.

## Screenshots

- Method:
  - A temporary Vite page, under `apps/shop-admin`, deleted before `next build`.
  - It rendered the real `RefundDialog`, `RetryRefundButton` and `ActionFailureNotice`, inside `LaxStaffAccessProvider`, with the app's real `globals.css` compiled by Tailwind.
  - The server actions were stubbed to answer `step_up_required`, `failed`, or never (pending). `next/navigation` was stubbed.
  - Captured with Chromium via Playwright, in light and dark, at 1280×800 and 375×812. Fonts fell back to the system face, because there is no `next/font`.
- Files are kept in the reviewer's scratch space, not committed, 14 states × 4 variants, with `log.txt`. The states are:
  - Refund: 01 form filled, 02 step-up, 03 reauthenticating (light 1280 only), 04 after Cancel with the form kept, 05 step-up again (no "could not confirm" wording, see finding 1), 06 failure notice, 07 pending.
  - Retry refund: 08 button, 09 confirm, 10 step-up, 11 after Cancel, 12 failure inside the confirm, 13 pending.
  - Editors: 14 both notices plus the danger notice.
- Horizontal overflow was 0 px in every capture. At 375px the dialogs sit 16 px from each edge and their footers stack.
- Both themes read correctly: warning Notice (amber), danger Notice (red), and the primary "Sign in again" in ink or near-white.

## Fixes after review

- Fix commit: `6b9e7ba0` on `fix/lax-admin-refund-step-up` (on top of `a64577c7`). Pushed as a normal commit. The PR body and the PR itself were not edited, and nothing was posted.
- Design followed: FBK-7 and FRM-12. I searched `docs/` and `packages/` for an approved "Confirm it's you" design with an in-page modal plus a small issuer confirm window (popup). There is none. FBK-7's kit note says the code is entered on the hosted sign-in page, which returns the person to the page, and the action does not resume by itself. `apps/auth` has no popup or `postMessage` confirm flow; its only confirm is the full-page hosted "Confirm it's you" behind `prompt=login`. So this is the redirect-and-resume fallback, with the in-page kit dialog in front of it.

### Finding 1 (blocker): fixed

- `signInAgainHref` moved to `components/step-up-reauth.client.ts`. It is now `/api/auth/login?reauth=1&returnTo=<path + query>`. The query string is kept (nit in finding 2), and the value still goes through `safeReturnTo` on the server.
- `/api/auth/login` with `reauth=1` calls `startStaffLogin({ reauth: true })`. That sends `prompt=login` and `max_age=0` through `buildAuthorizeUrl` (which already supported `maxAge`), and stores `reauthRequestedAt` (epoch seconds) in the httpOnly pending cookie. Any other `reauth` value is an ordinary sign-in with no `prompt` and no `max_age`.
- Callback: `completeStaffLogin` checks a reauth with `isFreshReauthentication`. The ID token's `auth_time` must be a number at or after `reauthRequestedAt − 30 s`, where the 30 s allows for Identity's clock running behind. A stale or missing one throws `StaffLoginError("reauth_not_fresh")` before the shop-api token exchange or any session write. The callback then:
  - keeps the existing session cookie and record, unchanged;
  - redirects to `/login?error=reauth_not_fresh&returnTo=<page>`. The page says "We could not confirm your sign-in". Its only button is "Sign out and sign in again", which is the existing `switch-account` POST: it clears the session, then signs in with `prompt=login`. There is no plain "Sign in again" button there, because that would bring back the same old sign-in.
  - A fresh reauth saves the new session and deletes the one it confirmed.
- I checked that a real fresh sign-in gives a new `auth_time`. Issuer `auth_time` is `session.createdAt` (`oidc-session-claims.ts:37`). The takeover store writes `createdAt: now` for the new record and carries over only `signedInAt`, the absolute-limit clock (`drizzle-session-takeover.store.ts:117,135`).
- Browser loop guard, like Bid's `REAUTH_LOOP_GUARD_KEY`:
  - `startStepUpReauth` writes `lax-admin:step-up-reauth-at` to sessionStorage, then navigates.
  - `useAdminAction` passes `recentStepUpReauth` to the kit `useStaffStepUp({ alreadyReauthenticated })`. So a second `step_up_required` within 10 minutes opens the dialog with `STAFF_STEP_UP_FAILED` inline, instead of the same prompt again.
  - The 10 minutes match the pending login cookie, so a slow sign-in with a code still counts, and it stays inside the 15-minute step-up window.
  - The stamp is cleared when a step-up action succeeds.
  - Editors' `ActionFailureNotice` shows a danger Notice with the same `STAFF_STEP_UP_FAILED` title and detail, and no "Sign in again" button.
  - Blocked storage is ignored. The guard then just doesn't apply; the server stays fail-closed.
- Resume: `RefundDialog` passes `keepDraft` to `useAdminAction`. Just before leaving, it stores the item, amount, reason and note under `lax-admin:step-up-draft:refund:<orderId>`.
  - On return to that order, the draft is read once and removed. It is checked field by field: the reason must be in the list, the amount must be a positive integer, and the note is capped.
  - The dialog then reopens with the info Notice "Your refund is as you left it. Nothing has been sent. Check it, then refund again."
  - It is never submitted by itself, and a new idempotency key is used.
  - A draft older than 10 minutes is dropped.
  - Retry refund has no form to keep. The six editors' forms are not kept (see open items).
- Server enforcement is unchanged and not loosened: `requireRecentAuthentication` on the shop-api routes, the BFF's `forward-admin-request` step-up check, and the 900 s window.

### Finding 2: suggested PR body (not posted)

I did not edit the PR. Here is an accurate body to paste:

```markdown
## Summary

- **Plan PR:** UX audit phase 4, group 1.1 PR 3 ("LAX Admin: RefundDialog and Retry refund on `useAdminAction` with `stepUpAction`. Editors use `StepUpNotice`"). It builds on the kit part in #1607.
- **Audit rows:** STF-3 and STF-4 †. The † re-auth path is fixed here (see "Sign in again"); the plan's "Verify on test" check against real Identity still needs doing before STF-4 is closed.
- What changed and why:
  - `useAdminAction` wires step-up through the kit `useStaffStepUp`, deleting LAX's own copy of the "Confirm it's you" dialog state (plan group 1.1).
  - **RefundDialog** (STF-3) runs on `useAdminAction` with `stepUpAction` "refund £X". A refund that needs a recent sign-in opens the kit "Confirm it's you" dialog ("To refund £420.00, sign in again"); Cancel keeps the form as typed. Other failures stay in the dialog as a danger notice. `StaffMutationError` lost its only user and is deleted.
  - **Retry refund** (STF-4) asks first with the kit `ConfirmActionDialog` ("Retry refund of £40.00?"; the same refund is reused, so the customer is never paid twice). A step-up opens the same kit dialog; a failure stays inside the confirm.
  - **Editors** (STF-4): merchandise product, editorial, home placements, featured list, home cover and import artwork render one `ActionFailureNotice`: the kit `StepUpNotice` for a step-up, else the same danger notice as before. Two hard-coded return paths now use the current page.
  - **"Sign in again" is a real fresh sign-in.** It goes to `/api/auth/login?reauth=1&returnTo=<page and query>`, which asks Identity for `prompt=login` and `max_age=0`. The callback accepts it only when the new `auth_time` is after the request; a stale one keeps the old session and shows "We could not confirm your sign-in" with "Sign out and sign in again". A fresh one replaces the old session.
  - **No loop.** A sessionStorage stamp set before leaving is passed to the kit as `alreadyReauthenticated`, so if the server still asks within 10 minutes, the dialog (or the editors' notice) says "We could not confirm your sign-in. Sign out, sign back in, then try the action again."
  - **Refund resumes.** Signing in again is a full-page sign-in on Identity. Before leaving, the refund's item, amount, reason and note are kept in this tab; back on the order, the dialog reopens with them and says nothing has been sent. It is never sent by itself. Editors' forms are not kept: after signing in, staff repeat the save.
  - shop-api logs the staff subject and route when it refuses a step-up (`shop_admin_step_up_refused`); no token or claims. The check is unchanged.
- User or operational impact:
  - Refund and Retry refund behave like Refund outside LAX, Mark payout paid and Bid refunds. Cancel keeps what was typed; "Sign in again" leaves the page and comes back to it, with the refund form restored.
  - Retry refund gains a level-1 confirm. Editors show the kit's step-up notice.

## Test evidence

- `apps/shop-admin` `vitest run --maxWorkers=2`: 187 files, 2,012 tests pass. New: login route (`reauth=1` → `prompt=login`, `max_age=0`; ordinary login has neither), callback (stale reauth refused, session kept; fresh reauth replaces it), a round trip from the browser href through login, the authorize URL, the callback and the saved session to the BFF step-up check (fresh → retry forwarded; stale → refused, no loop), the loop guard and draft helpers, and RefundDialog restore and "could not confirm".
- `tsc --noEmit` and `next build` for `apps/shop-admin`; shop-api step-up tests and `tsc`; biome; root guardrails: all pass.
- Screenshots in `docs/pr-screenshots/pr-1620/` (light and dark, 1280 and 375).
- Not run: Playwright E2E against real Identity (needs the signed-in test stack). STF-4 † stays open until that check.
```

### Finding 6: done, small

- `requireRecentAuthentication` (`apps/shop-api/src/plugins/shop-admin-auth.ts`) logs `warn {subject, route} shop_admin_step_up_refused` just before it throws. It carries the staff subject and the route pattern, with no `auth_time`, token or claims. The decision and the error are unchanged.
- No audit row was added. There is no audit port at that point (it is a plugin helper, before any handler), so this stays a log line.

### Nits

- Finding 2's nit: `returnTo` now keeps the query string.
- Finding 11 (`failure` side channel in `useAdminAction`) is unchanged.

### Tests added or changed

- `app/api/auth/login/route.test.ts` (new, 4 tests):
  - `GET ?reauth=1&returnTo=/orders/x?tab=refunds` gives a 307 to Identity's authorize URL, with `prompt=login` and `max_age=0`, and the pending cookie holds `returnTo` with its query plus `reauthRequestedAt`.
  - An ordinary login has neither `prompt` nor `max_age`.
  - `reauth=yes` is ordinary.
  - An off-site `returnTo` becomes `/overview`.
- `app/api/auth/callback/route.test.ts` (+2):
  - A stale reauth is refused: `/login?error=reauth_not_fresh&returnTo=…`, with the session cookie untouched and nothing deleted.
  - A fresh reauth swaps the session and deletes the old one.
- `app/api/auth/step-up-reauth.round-trip.test.ts` (new, 4 tests): the real `startStepUpReauth` href → login route → authorize URL → callback → real `completeStaffLogin`, with Identity faked only at the token endpoint and the ID token check → memory session store → real `forwardAdminRequest` step-up check.
  - Before: the refund is refused.
  - Fresh `auth_time`: redirect to `/orders/x?tab=refunds`, the new session's `authTime` is the new one, the old session is gone, and the retry is forwarded.
  - Stale `auth_time`: refused, the old session is kept, the retry is still refused, and `recentStepUpReauth()` is true, so the kit shows the failed state.
  - Missing `auth_time`: refused.
- `components/step-up-reauth.client.test.ts` (new, 4 tests): the href, the stamp and its window, take-once drafts and their expiry, and blocked storage.
- `orders/refund-dialog.component.test.tsx` (+3):
  - Sign in again keeps the draft, and on return the dialog reopens with amount and note and nothing is sent; a second visit starts empty.
  - A second `step_up_required` after signing in shows "We could not confirm your sign-in".
  - A successful refund clears the guard.
- `action-failure-notice.client.test.tsx` (+1, 1 updated): the href now has `reauth=1`, and the notice shows the failed wording after a recent reauth.
- `login-error.vm.test.ts` (+1): the `reauth_not_fresh` view.
- shop-api `plugins/shop-admin-auth.test.ts` (+2): a refusal logs the subject and route without the token, and a recent sign-in logs nothing.

### Gates on `6b9e7ba0`

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Pass |
| `pnpm turbo run build --filter=@auction/shop-admin^...` (and `@auction/shop-api^...`) | Pass |
| `apps/shop-admin` `vitest run --maxWorkers=2`, full suite | 187 files, 2,012 tests pass. This includes `admin-proxy-policy.test.ts` and `forward-admin-mutation.test.ts`. |
| `apps/shop-admin` `tsc --noEmit` | Pass |
| `apps/shop-admin` `next build` (`--max-old-space-size=6144`) | Pass. The only warnings are pre-existing ones in `root-error-panel.client.tsx` and `global-error.tsx`. |
| `apps/shop-api` vitest: `src/plugins`, `admin-auth.routes.test.ts`, `step-up-paths.guard.test.ts` | 6 files, 69 tests pass |
| `apps/shop-api` `tsc --noEmit` | Pass |
| `biome check` on the 21 changed or added files | No errors |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:datetime`, `lint:brand-name` | All pass |

- I did not run the full shop-api suite. Only its step-up and plugin tests are affected.
- CI on `6b9e7ba0` had not reported when I wrote this.

### Screenshots

- Method:
  - A temporary Vite page, deleted before the build and the commit.
  - It rendered the real `RefundDialog`, `RetryRefundButton` and `ActionFailureNotice` inside `LaxStaffAccessProvider`, with the app's `globals.css` compiled by Tailwind.
  - The server actions were stubbed to answer `step_up_required`. `next/navigation` was stubbed.
  - `/api/auth/login` was intercepted with a 204, so the click was recorded and not followed.
  - Chromium via Playwright, light and dark, 1280×812 and 375×812.
- Committed in `docs/pr-screenshots/pr-1620/`, 6 states × 4 variants:
  - 01 refund step-up dialog
  - 02 refund "could not confirm" after a reauth
  - 03 refund restored after return
  - 04 retry refund "could not confirm"
  - 05 editor "could not confirm" notice
  - 06 editor step-up notice
- Measured in the harness:
  - Clicking "Sign in again" went to `/api/auth/login?reauth=1&returnTo=%2Forders%2Fo-1042%3F…`. It wrote the stamp and the draft `{"target":"","amountPence":42000,"reason":"damaged_in_transit","note":""}`.
  - The restored dialog showed 420.00, "Damaged in transit" and the note.
  - Horizontal overflow was 0 px in all 24 captures, with no page errors.

### Still open

- The popup confirm window ("small issuer confirm window") is not built. There is no approved doc for it in the repo, and `apps/auth` has no popup or `postMessage` confirm flow. It needs issuer work first: a confirm page that can run in a popup, then report back to its opener on the LAX Admin origin. Until then, "Sign in again" is a full-page round trip with the refund draft restored.
- Editors' forms (six) are not kept across the sign-in. Staff repeat the save. Editors aren't on the step-up list; their `step_up_required` comes from a session that can't be renewed (finding 5), and the guard now says "could not confirm" when signing in didn't help.
- STF-4 † still needs the plan's "Verify on test" check against real Identity: that `prompt=login` plus `max_age=0` really shows the hosted "Confirm it's you", and that the new `auth_time` passes shop-api.
- Finding 6: there is still no audit row, only a log line.
- Finding 7 (future-skew leeway on the server step-up checks) is unchanged. The new callback check allows 30 s for Identity running behind, but the shop-api and BFF checks still refuse any future `auth_time`.

## Final recheck
Verdict: SHIP

- Head rechecked: `6b9e7ba0` on `fix/lax-admin-refund-step-up`. It is the latest head and has the fix commit on top of `a64577c7`. Nothing on the PR branch was changed, and nothing was posted.
- I checked every claim in "Fixes after review" against the code and ran my own tests. The finding 1 blocker is fixed, server enforcement is unchanged and fails closed, and CI is green. What remains open is not blocking (see the end of this section).

### 1. "Sign in again" now asks for a fresh issuer sign-in and returns without a loop: verified

- Code path:
  - `startStepUpReauth` writes the loop-guard stamp, then goes to `/api/auth/login?reauth=1&returnTo=<path+query>` (`components/step-up-reauth.client.ts`).
  - The login route sets `reauth` only for the exact value `1` and passes `startStaffLogin({ reauth: true })`. That puts `prompt=login` and `max_age=0` on the authorize URL through `buildAuthorizeUrl`, and `reauthRequestedAt` in the httpOnly pending cookie.
  - In the callback, `completeStaffLogin` verifies the ID token first: signature, issuer, audience and nonce. Then `isFreshReauthentication` needs a finite numeric `auth_time` that is at least `reauthRequestedAt − 30 s`. That check runs before the shop-api token exchange and before any session is saved.
  - A fresh sign-in saves a new session, deletes the old one, and redirects to `safeReturnTo(returnTo)`.
  - A stale or missing `auth_time`, or a garbage `reauthRequestedAt`, throws `reauth_not_fresh`. The old session is kept, and the redirect goes to `/login?error=reauth_not_fresh&returnTo=<safeReturnTo>`.
  - That page does not auto-redirect, because an error is present. It offers only "Sign out and sign in again": the origin-checked `switch-account` POST, which deletes the session and signs in with `prompt=login`. It has no plain "Sign in again" link back into a silent sign-in.
- Issuer side: Better Auth's OIDC provider honours `prompt=login` and `max_age` (`apps/auth/src/services/oidc-login-prompt.ts`). `auth_time` is `session.createdAt` (`oidc-session-claims.ts:37`), and a new sign-in writes `createdAt: now` (`drizzle-session-takeover.store.ts:117`). So a real fresh sign-in gives a new `auth_time`.
- **My test, with a fake issuer on a real HTTP server**: `review-tests/zz-review1620-fake-issuer.round-trip.test.ts`, 15/15 pass. I ran it inside `apps/shop-admin` and then deleted it there.
  - The fake issuer is a local `node:http` server. It has an authorize endpoint that validates `client_id`, `redirect_uri`, `response_type` and S256, a token endpoint with Basic client auth, PKCE verification and single-use codes, RS256-signed ID tokens, and JWKS.
  - Everything in LAX Admin is real:
    - `startStepUpReauth`
    - the login and callback route handlers
    - `startStaffLogin` and `completeStaffLogin`
    - `createFetchTokenEndpoint`
    - `verifyIdentityToken`, with a real JWKS fetch and signature check
    - the memory session store
    - the BFF `forwardAdminRequest` step-up check
  - Only `next/headers` cookies and the container lookup are stubbed. A small "browser" follows the 30x hops and throws if there are more than 12.
  - The fake issuer starts a new session only when it sees `prompt=login` or `max_age=0`. An `ignorePrompt` switch makes it model a silent issuer.
  - Fresh path: the hops are exactly `/api/auth/login` → issuer `/authorize` → `/api/auth/callback` → `/orders/o-1042?tab=refunds`. The issuer received one authorize request, with `prompt=login` and `max_age=0`. The new session holds the issuer's new `auth_time`, the old session is deleted, and the pending cookie is cleared. The refund through the BFF was refused before and is forwarded after. There is no loop.
  - Silent issuer: 3 hops end on `/login?error=reauth_not_fresh&returnTo=/orders/o-1042`. The old session is kept, and the refund is still refused. `recentStepUpReauth()` is true, so the kit shows "We could not confirm your sign-in" instead of the same prompt. The `/login` view has `showRetrySignIn=false` and offers "Sign out and sign in again".
  - An ordinary login (`reauth` absent, `0`, `true` or `yes`) sends no `prompt` and no `max_age`.
  - **No open redirect.** These `returnTo` values all land on `/overview` on the admin origin, on both the fresh and the stale path. The stale path also puts a sanitised `returnTo` on `/login`:
    - `https://evil.example/steal`
    - `//evil.example/steal`
    - `/\evil.example/steal`
    - `\\evil.example`
    - `javascript:alert(1)`
    - ` //evil.example`
    - `/<TAB>/evil.example`
    - `http:evil.example`
    - an empty value
  - `/%0d%0aLocation:…` stays a literal same-origin path, and no header is injected.
  - A tampered pending cookie can't redirect off-site either. With an off-site `returnTo` and a garbage `reauthRequestedAt`, the callback refuses as `reauth_not_fresh` and sends the person to `/overview`. With `reauthRequestedAt` removed, it becomes an ordinary sign-in that saves the old `auth_time`, so the BFF still refuses the refund.
- Committed tests from the PR that I re-ran: `login/route.test.ts`, `callback/route.test.ts`, `step-up-reauth.round-trip.test.ts`, `step-up-reauth.client.test.ts`, `refund-dialog.component.test.tsx` and `action-failure-notice.client.test.tsx`. All pass.

### 2. Server-side step-up is unchanged and fails closed: verified

- In `git diff 58fb1d22..6b9e7ba0`, the only server-side change in `apps/shop-api` and `packages/` is the new log line in `requireRecentAuthentication`. Its condition, its error and the 900 s window are untouched. `forward-admin-request.ts`, `admin-proxy-policy.ts` and `SHOP_ADMIN_STEP_UP_PATHS` are untouched too.
- `isRecentStaffAuthentication` and the BFF's `assertRecentAuthentication` both refuse a null, non-finite, zero, future or older-than-window `auth_time`.
- **My test**: `review-tests/zz-review1620-step-up-refusal.test.ts`, 12/12 pass. It runs Fastify `inject` against the real `createShopApiApp` and covers `POST /admin/v1/refunds` and `/admin/v1/refunds/retry`.
  - `auth_time` was missing, now − 901 s, now + 30 s, `"abc"`, `0` or `null`.
  - Every case returns 403 `shop.step_up_required`, and neither `requestRefund` nor `retryRefund` runs.
  - The client's `x-auth-time` header and `auth_time` in the body are ignored.
- I also re-ran `admin-auth.routes.test.ts`, `src/plugins` and `step-up-paths.guard.test.ts`. All pass. One `admin-auth` case timed out once with 2 workers under shared CPU load. It passed with 1 worker, and the test is not touched by the PR.

### 3. Refusal logging: verified, and no secrets leak

- The fix adds a log line, not an audit row: `warn {subject, route} "shop_admin_step_up_refused"`, written just before the throw.
- My test captures every `request.log` call. On each refusal there is exactly one such line, with `args[0]` equal to `{subject:"finance-subject", route:"/admin/v1/refunds[/retry]"}`.
- The warn and error lines (this one plus the error handler's `shop_api_client_error {code,statusCode,msg}`) contain no bearer token, no `auth_time` key and no `auth_time` value. The 403 body has no token either.
- Fastify's own "request completed" info line is passed the raw reply object, and pino's serializers reduce it before writing. That is pre-existing behaviour, not this PR's.
- There is still no audit row, as the fix notes say. That is acceptable: FBK-7 doesn't ask for one.

### 4. Screenshots: my own harness

- Method:
  - A temporary Vite page under `apps/shop-admin`, deleted afterwards.
  - It rendered the real `RefundDialog`, `RetryRefundButton` and `ActionFailureNotice` inside `LaxStaffAccessProvider`, with the app's `globals.css` compiled by Tailwind.
  - The server actions were stubbed to `step_up_required`, and `next/navigation` was stubbed.
  - `/api/auth/login` was intercepted so the click was recorded, not followed.
  - Captured with Playwright Chromium at deviceScaleFactor 1, light and dark, at 1280 and 375 px.
- Files are in `screenshots/final-recheck/`, 7 states × 4 variants, with `log.txt`:
  - `01-refund-step-up-*`: the kit "Confirm it's you" dialog ("To refund £420.00, sign in again…").
  - `02-refund-could-not-confirm-*`: after a recent reauth, the dialog shows a danger notice "We could not confirm your sign-in. Sign out, sign back in, then try the action again."
  - `03-refund-restored-*`: back from sign-in, the dialog reopens with £420.00, "Damaged in transit" and the note, plus the info notice "Your refund is as you left it. Nothing has been sent."
  - `04-retry-confirm-*`: the level-1 confirm "Retry refund of £40.00?".
  - `05-retry-step-up-*`: the step-up after confirming a retry.
  - `06-editor-step-up-notice-*`: the editor's kit `StepUpNotice` (amber, with "Sign in again") above the danger notice.
  - `07-editor-could-not-confirm-*`: the editor after a recent reauth, a danger notice with no button.
- Measured in the harness:
  - "Sign in again" went to `/api/auth/login?reauth=1&returnTo=%2Forders%2Fo-1042%3F…` and kept the query.
  - It stored the stamp and the draft `{target:"",amountPence:42000,reason,note}`.
  - There were 0 page errors, and horizontal overflow was 0 px in all 28 captures.
  - At 375 px the dialogs sit 16 px from each edge and their footers stack. Both themes read correctly.

### 5. CI on `6b9e7ba0`: green

- 41 check runs: 40 succeeded and 1 was skipped (`art-browser-gates`, a path filter). Those include `ci-result`, `test`, `build`, `static-checks`, `browser-gates`, `account-browser-gates`, `shop-api vitest` 1–4, `web vitest` 1–8, `api vitest` 1–2, `shop-v1-phase-smoke` (admin-routes, integration, contracts, shop-build), `identity boundary conformance`, `identity-portability` and `auth-role-contract`.

### Gates I ran on `6b9e7ba0`

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile`; `turbo build --filter=@auction/shop-admin^... --filter=@auction/shop-api^...` | Pass |
| `apps/shop-admin` `vitest run --maxWorkers=2`, full suite, with my fake-issuer test | 188 files, 2,027 tests pass (2,012 from the PR plus my 15) |
| `apps/shop-admin` `tsc --noEmit`, with my test present | Pass |
| `apps/shop-api`: my refusal test, `admin-auth.routes`, `src/plugins`, `step-up-paths.guard` | Pass (see section 2 on the one load timeout) |
| `apps/shop-api` `tsc --noEmit` | Pass |
| `biome check` on the PR's 31 changed TS/TSX files | No errors |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, `lint:test-mocks` | All pass |

- I did not run `next build` again. CI `build` is green on this head, and the fix commit changes no build config.

### Not blocking

- In the "could not confirm" state, the kit dialog (capture 02) still shows a primary "Sign in again" button under a notice that says "Sign out, sign back in". That button now forces `prompt=login`, so it is a real fresh sign-in and not a loop. But the words don't match. Wording it "Sign out and sign in again", or pointing it at `switch-account`, would be clearer. This is a kit behaviour (`useStaffStepUp` failed state), so it can be done later.
- The loop-guard stamp lasts 10 minutes in the tab and is cleared only when a step-up action succeeds. Suppose a staff member signs in again for a refund, doesn't retry it, and within 10 minutes an editor save hits `step_up_required` from a session that can't be renewed. The editor then shows "could not confirm", with no button, instead of the `StepUpNotice`. This is rare, and it fails safe.
- A crafted `returnTo=/api/auth/login?reauth=1…` link would prompt for sign-in again after each sign-in. That is a self-inflicted nuisance on the same origin, not a security issue. Normal use never produces it, because the href is built from `window.location`.
- Still open from "Fixes after review", and accepted:
  - STF-4 † needs the plan's "Verify on test" check against real Identity.
  - The popup confirm is not built.
  - Editors' forms are not kept across the sign-in.
  - There is no audit row, only a log line.
  - The future-skew leeway on the server checks is unchanged.
