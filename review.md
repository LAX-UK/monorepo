Verdict: SHIP

# PR #1744 review: Bid admin P2 batch (D62/63, D64, D66, CA mask)

Head reviewed: 0907a8096. No blocking defects. Merge once CI is green: `api vitest (2/2)` failed on an
uncaught "terminating connection due to administrator command" during teardown of
`src/services/reoffer/reoffer-legacy-premium.integration.test.ts` (404/404 files and 3556/3556 tests
passed; that file is not touched by this PR). Re-run the job. Other jobs were still pending at review time.

## Verified

- Users lookup (`GET /admin/users/lookup`): still `requireUsersDirectory` plus `assertAdminAccess` in
  `AdminUserService.getByIds`. Ids reach SQL only through `inArray(...)` (bound parameters). At most 50 ids
  of at most 191 chars; the 9,600-char query limit covers 50 x 191 + 49 commas. No new enumeration surface:
  the same staff can already list the directory.
- Legal-entity browse: still `requireLegalEntityBrowse`. `memberUserId` and `createdByUserId` reach SQL
  only through `eq(...)` (bound). The role column is visible only to staff who can already browse entities.
- Membership SQL run against Postgres 16 with every migration applied, through the real
  `DrizzleAdminLegalEntityBrowseReader`. Fixture: active finance member, owner, removed admin, invited but
  not accepted, removed then re-added as viewer. Result: exactly 3 rows (finance, owner, viewer) with no
  duplicates. The removed and unaccepted memberships are excluded, and the re-added row shows its current
  role. Combined with `q` and `status` it still returns 3. An injection-style id returns 0. Without the
  filter, `memberRole` is null. Every member insert path sets `acceptedAt`, so the creator's own entities
  still appear. Entities have no soft delete, and archived entities show as before.
- Ordering: newest first, then amount descending, then id. The staff-ui `sortRows` keeps ties in input order,
  so the default "Placed" sort keeps this order. The test reproduces the walk case (£105 above £151).
- Payouts: `hammer` is "" exactly when `oldRule` is true. The badge is the kit `StatusBadge`, and on phones it
  stays visible in the Reference (meta) column while the Hammer column is hidden.
- Workflow: under `bash -euo pipefail` the loop masks each body line, skips the header, footer and blank
  lines, handles a last line without a newline, and returns 0. `GITHUB_ENV` output is unchanged.
- UI uses the staff-ui kit throughout (StatusBadge, Section, EmptyState, StaffButton, PersonCell, StaffMoney).

## Findings (all P3, non-blocking)

1. P3, copy/design: `apps/web/src/components/admin/user-detail-context-rail.tsx:62` and
   `admin-user-commerce-panel.tsx:383,392`. The list now includes every membership: the personal entity, a
   buying organisation where the person is `buyer_agent`, and `viewer`/`finance` seats. "Seller
   organisations" no longer describes all of them. Fix: title "Organisations" with the role shown, or keep
   "Seller" and filter to seller-capable roles.
2. P3, logic: `apps/web/src/lib/admin/load-admin-client-detail.ts:137` (and the attention input at :146).
   The Submissions metric and the attention items now count organisations where the person is only a
   viewer or finance member. Scenario: a finance seat on a large gallery shows that gallery's submission
   count on the employee's record. Fix: use owner/admin/consignor memberships for those figures.
3. P3, false empty state: `load-admin-client-detail.ts:121`. A forbidden or failed browse becomes `[]`, so
   the rail says "This client does not belong to one" to staff without legal-entity browse. Fix: pass a
   forbidden/error state and show "You can't see organisations" or a retry. The behaviour existed before,
   but the new copy now states that the client has no membership.
4. P3, completeness/perf: `apps/web/src/lib/data/http/admin-users.reader.ts:45`. Results are cut off
   silently at 50 and there is one `getAdminLegalEntityById` call per row (N+1). Fix: check `total` and
   page, or take the fields from the browse row.
5. P3, typing: `user-detail-context-rail.tsx:13` and
   `packages/persistence/src/lib/admin-legal-entity-browse.types.ts:12` type the role as `string`. Use
   `LegalEntityMemberRole`, since the database column is that enum.
6. P3, duplication: `AdminLegalEntityListRow` is declared in both `admin-legal-entities.shared.ts` and
   `admin-legal-entities.types.ts`, and this PR extends both. Keep one.
7. P3, tests: the reader test mocks the DB, so it does not exercise the EXISTS or role subquery. Add a DB
   integration test with the five-membership fixture above.
8. Nit, `.github/workflows/worker-task-test.yml:71`: a very short last base64 line (for example `Ag==`) is
   masked as well and can star out matching text elsewhere in the log. This is harmless.

## Design mismatches

- Rail title against content (finding 1). The role appears in the rail but not in the Legal entities panel,
  so the two lists of the same organisations differ.
- D63 lists the N12 rewritten "Up to £200" rows, which are out of scope here (N12 is deferred). The PR body
  should say that so D63 is not closed as fully fixed.
- No date or spacing changes. The badge gap (`gap-1.5`) matches the kit.
