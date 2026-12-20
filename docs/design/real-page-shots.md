# Real-page shots for kit PRs

A component harness shows a lax kit part on its own. A kit PR also has to be checked where the part
actually renders, so every kit PR attaches **real-page before and after shots**.

`scripts/real-page-shots.mjs` starts the relevant Next.js app in dev (or reuses one already
listening), visits each route at 1440 and 375 in light and dark, waits for fonts, images and the
network, and writes PNGs.

## Rule for kit PRs

Every kit PR (anything under `packages/ui` or the kit adoption plan,
`docs/design/lax-bid-kit-adoption-plan.md`) must attach real-page before/after shots for the routes it
touches, committed to a **`shots/` branch** (for example `shots/2026-12-17-<topic>`), never to the PR
branch. Link the branch in the PR body. It is not part of required CI yet.

## Backing stack

The script does not start the backing services; use the same stack the browser gates use
(`apps/web/e2e/README.md`, `.github/workflows/account-e2e-pr.yml`): Postgres and Redis seeded with
`db:seed:local` (plus `db:seed:demo-full` and `db:seed:check-accounts` for lax account), the API on
:3001, the auth app on :3003, and shop-api on :3011 for lax shop, lax art and lax account. A route whose
service is down is reported as skipped with the address that did not answer.

Signed-in routes use only the e2e fixtures: the repo's own Playwright setup projects
(`apps/web/e2e/auth.setup.ts`, `apps/account/e2e/auth.setup.ts`) sign in the documented seed
accounts on a local database. Never pass real credentials; the env names the specs read
(`PLAYWRIGHT_BUYER_EMAIL`, `ACCOUNT_E2E_COLLECTOR_EMAIL`, ...) override the seed defaults.

## Usage

```bash
node scripts/real-page-shots.mjs --list
node scripts/real-page-shots.mjs --routes bid-home,bid-lot --out /tmp/shots
node scripts/real-page-shots.mjs --compare origin/main --out /tmp/shots   # before/after
```

Options: `--routes`, `--out` (default: a new folder under the system temp directory, printed at start), `--compare <git-ref>`, `--widths 1440,375`, `--schemes light,dark`,
`--scale`, `--no-start`, `--chromium <path>` (or `LAX_SHOTS_CHROMIUM`), `--keep-worktree`.

Default routes: lax bid (`bid-home`, `bid-sale`, `bid-lot`, `bid-search`, `bid-sell`, `bid-my-bids`,
`bid-purchases`, `bid-settings`, and the onboarding screens `onboarding-org-type`, `onboarding-org-identity`, `onboarding-org-details`, `onboarding-org-documents`, `onboarding-org-connect`, `onboarding-org-steps-sheet` (they need `PLAYWRIGHT_ORG_ONBOARDING_ENTITY_ID`, a seeded draft organisation), `onboarding-identity` (with a featured lot) and `onboarding-identity-verify`), lax account (`account-overview`, `account-security`,
`account-profile`), Bid admin (`admin-list`, `admin-record`, `admin-dialog`, the lot filter sheet,
shot at 1023 and 375), lax shop (`shop-home`, `shop-product`) and lax art (`art-home`, `art-product`).

Web is started with `next dev` (webpack), not `pnpm dev`: Turbopack dev cannot load `node:net` in
`apps/web/instrumentation.ts`.

`--compare <ref>` creates a worktree of the ref, installs and builds the app's packages there, and
renders it as `before/`, then renders the working tree as `after/`. The ports must be free, because
both passes use the same ones. It writes `summary.md` and `summary.json` with a per-route pixel-diff
percentage (`pngjs`, already in the lockfile as a transitive dependency; nothing is added).
Without a compare, the same files list each shot's result.
