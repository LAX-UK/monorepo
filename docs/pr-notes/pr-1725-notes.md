# PR 1725 notes

## Merge with main

- Merged `origin/main` into the branch (#1720 has merged). The only conflict was `docs/design/bid-auth-e2e-test-plan.md`, rows R-AA3 and R-AA4. I kept this branch's R-AA3 wording (spec written) and main's fuller R-AA4 row.
- Removed the `test.fixme` for R-PS1 in `org-roles-seller-money-guard.spec.ts`, so the test now runs.
- `lint:e2e-tags` and `tsc --noEmit` for `apps/web` are clean.
- The spec passed twice in a row against the seeded local stack (fresh database, API, auth and web started the way `e2e-pr.yml` does): the owner's capture and refund are refused with 403 and the payment is unchanged.
