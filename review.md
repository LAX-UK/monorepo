Verdict: FIX FIRST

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
