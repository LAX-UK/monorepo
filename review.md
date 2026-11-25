# Review of PR #1729 (`fix/r2-deletion-banner`) against audit finding N-P1-1

Reviewed head: `f971aaff` (2 commits on top of `a38933a9`). Finding: `origin/review-notes-audit-r2-auth-account:audit.md`, N-P1-1. After someone asks to delete their account, the "Your account will be deleted on …" banner and "Keep my account" never appear, because the issuer route drops `deletionRequestedAt`.

## What the PR changes

| Hop | Before | After |
|---|---|---|
| Issuer DB reader (`drizzle-account-security-facts.reader.ts`) | Already returned `deletionRequestedAt` (ISO string or null) | Unchanged. It now has a Postgres integration test. |
| Service port (`account-security-facts.service.ts`) | `deletionRequestedAt?: string \| null` (optional) | Required: `string \| null`. A reader that leaves it out no longer type-checks. |
| Issuer route (`account-security-facts.routes.ts`) | Hand-picked 3 fields, which dropped the date | `accountSecurityFactsSchema.parse(facts)`. Zod's default strip still removes extra fields. A missing required field throws, which gives a 503 and calls `onReadFailure`. |
| Shared contract (`identity-contracts/account-security-facts.ts`) | `.nullable().optional()` | `.nullable()`, so the field is required |
| Account reader (`issuer-security-facts-reader.ts`) | `safeParse` with the shared schema | Unchanged code. Through the stricter schema it now rejects a body that has no date. |
| Account loader and shell (`load-account-session.ts`, `account-shell.tsx`, `deletion-banner.vm.ts`) | Banner built from `liveSecurity.deletionRequestedAt` | Unchanged |
| Banner UI (`deletion-scheduled-banner.client.tsx`) | Warning `Alert`, `NoticeTitle`, outline `LoadingButton` "Keep my account" | Unchanged. The established design is kept. |

## Verification (this run)

- `pnpm install --frozen-lockfile` and a build of the workspace dependencies. `tsc --noEmit` passes for `apps/auth` and `apps/account`. `biome check` passes on all three packages.
- Tests on the PR head:
  - `identity-contracts`: `account-security-facts.test.ts` passes (3 tests).
  - `apps/auth`: routes and service suites pass (18 tests).
  - The new `drizzle-account-security-facts.reader.integration.test.ts` passes (2 tests) against local PostgreSQL 16 with migrations applied (`pnpm --filter @auction/db db:migrate`). Without `DATABASE_URL` it skips. CI's test job sets `DATABASE_URL`, so it runs there.
  - `apps/account`: the full suite passes (125 files, 1113 tests).
- **Tests fail without the fix.** I put back `main`'s route, contract and service (kept the new tests), rebuilt `identity-contracts` and reran:
  - Route: 4 tests fail, including "returns the facts…" (the date is missing) and "answers 503 rather than a body without deletionRequestedAt".
  - Contract: "requires deletionRequestedAt…" fails.
  - Account reader: "returns null for … a bad body" fails, because the 3-field body is accepted.
- **End to end across hops (temporary test, not committed).** The chain was: a real Postgres `user` row → `DrizzleIdentitySubjectRepository.markDeletionRequested` → the real drizzle reader → `AccountSecurityFactsService` → the real Hono route (client auth and introspection stubbed) → Account's `createIssuerSecurityFactsReader`, with `fetch` routed into the route → `buildDeletionBannerVm`.
  - PR head, before cancel: `{"twoFactorEnabled":false,"hasPassword":false,"backupCodesRemaining":null,"deletionRequestedAt":"2026-11-20T10:00:00.000Z"}` gives banner `{"dueOn":"20 December"}`.
  - After `cancelDeletionRequested`: `deletionRequestedAt: null` gives banner `null`. **Cancelling works and the banner goes away.**
  - With `main`'s route and contract put back: `{"twoFactorEnabled":false,"hasPassword":false,"backupCodesRemaining":null}` gives banner `null`. This is the audit's live result exactly.
- **Cancel path in the UI.** "Keep my account" calls `cancelAccountDeletionAction` → `identity.cancelDeletion` → issuer cancel route → `cancelDeletionRequested`, which sets `deletion_requested_at` (and the hold and reminder columns) to null.
  - The banner switches to the success confirmation in place (covered by `deletion-scheduled-banner.client.test.tsx`).
  - The next page load reads the facts live (`cache: "no-store"`, per-request `cache()`), so no banner is shown.
- **Can the field be dropped again?** Not silently on the issuer side:
  - A reader without the date fails type-checking (the port field is required).
  - At run time the route parse fails with a 503 and `onReadFailure`, which is loud. It cannot return a body without the date.
  - Extra fields are still stripped (the test "never passes through fields beyond the documented facts" passes).
- **Merge with current `origin/main` (`8d3ff63f`).** `git merge-tree` is clean. None of the 3 new commits on main touch files in this PR.
- **UI:** no UI file changed (the banner component, `AccountFrame` and `NOTICE` are all unchanged). So I did not do a light/dark or 375px rendering pass. The design is the one already established.

## Notes (not blocking)

1. **Deploy window and rollback.** The Account reader now rejects a body without `deletionRequestedAt`. If Account is live before the new auth (or auth is rolled back on its own), every security-facts read on Account returns null until the versions match:
   - two-step status falls back to what the ID token says;
   - no banner is shown.

   This fails safe, not open, and it is short if auth rolls out first. Deploy auth before Account, or in the same release.
2. **Account drops a bad body without logging (this was already the case).** In `issuer-security-facts-reader.ts`, `safeParse` failure returns null with no log, unlike the `!response.ok` and `catch` branches. Because this PR makes the schema stricter, a future drift would quietly empty all security facts on Account. Suggested follow-up: `if (!parsed.success) { console.warn("account_security_facts_unavailable", { reason: "invalid_body" }); return null; }`. Log no body content.
3. No browser e2e covers X-11 (request deletion, see the banner, Keep, banner gone). The temporary cross-hop test above shows the contract works. A permanent Account e2e or contract test that chains route → reader → banner would guard the seam that broke here. It is optional and can be a follow-up.

Verdict: SHIP
