Verdict: SHIP

# Review of PR #1741: only an administrator suspends or restores a LAX Admin-only account

Head reviewed: f1af8b7cc (2 commits on main, 0 behind).

## The rule

`assertModeratable` (apps/api/src/services/admin-user.service.ts:276-293) now runs the shared
`refuseUnlessAdminForStaffTarget` (services/admin/staff-target.ts) for every target. Checked:

- Bid staff: `role === "staff"` or any Bid staff role in force. The DB check constraint (0054)
  keeps `role` to `staff`/`client`, so dropping `normalizeUserRole` loses nothing.
- LAX Admin: `holdsAnyCurrent` uses `notEndedAt(now)`. Current and upcoming grants count, ended ones
  do not, and unknown role names count. It fails closed, as intended.
- More than one role: an actor holding client_services and administrator passes. A target holding
  roles in both products is refused at the first check that matches.
- An actor with LAX Admin roles only has no Bid staff roles, so `requireUserModeration` stops them
  at the route.
- Suspending yourself is still refused before the check (`cannot_suspend_self`).
- Bulk: `suspendMany` and `unsuspendMany` resolve every target and run the rule on all of them
  before the single `suspender` call. A refusal therefore means nothing is written. The bulk route
  goes through the same methods (admin-user-application.service.ts:150-153).

## Findings

1. P3 performance: the bulk path makes one `holdsAnyCurrent` query per target, one after another.
   That is up to 50 round trips (admin-user.service.ts:280). Fix: add a batch reader
   (`holdersAmong(ids, now)`), or at least run the checks with `Promise.all`. This is not a
   security problem.
2. P3 container: `create-user-profile-services.ts:209` creates a second
   `DrizzleLaxAdminRolesRepository`. `container.ts:296` already has one. The repository holds no
   state, so this is harmless. Passing the shared instance in would keep the wiring in one place.
3. P3 tests: no test covers a target whose LAX Admin grant starts later or has already ended. The
   rule and repository from #1719 cover it, so this is optional.

## Tests

- Without the fix, both new tests fail. The service test's targets are `role: "client"` and the
  old check only looked at `role === "staff"`, so the suspender would be called. In the route test,
  `holdsAnyCurrent` returns true, and without the fix the route answers 200 instead of 403.
- Single and bulk refusals both assert that nothing is written. The administrator path is tested.

## Other paths that can lock out or change a staff account

- Role change: `PATCH /users/:id/role`, `/staff-role`, `POST /staff/:id/roles[/remove]` and
  `/staff/:id/lax-admin-roles[/remove]` all need `user.invite`, plus step-up. Confirmed
  administrator-only (staff-role-table.test.ts: `staffRolesGranting(["user.invite"])` is
  administrator). `PATCH /users/:id/profile` also needs `user.invite`.
- Delete: confirmed there is no admin account-delete route. Data requests only erase marketing
  enquiries. Shop admin erasure is for guests only (`lead.erase`). The Identity disable and
  revoke-all routes are internal, and Bid calls them only for the user's own sessions.
- Two-step reset and email move already use the same rule (#1719). Impersonation needs
  `platform.admin.full`.
- Shop API (LAX Admin) has no suspend or role route for accounts.
- For information only: an AML decision (`aml.review`) can set `amlHoldStatus` on any profile, a
  staff one included. That holds Bid trading, not sign-in or admin access. Not a lockout, so no
  change is needed here.

## CI

Every check passed except `home-lighthouse`, which was still running (Lighthouse step) when this
was reviewed. That job runs Lighthouse on the Bid home page, and this PR changes only API service
and container code, so it is unrelated. Wait for it to finish before merging.

No AI attribution in the PR body or commits.
