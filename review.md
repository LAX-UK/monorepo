Verdict: SHIP

# Review: #1599, replace colour utilities that resolve to nothing, and check them in lint

Plan: 3.1 PR 2 (TCM-28). This PR closes TCM-28.

## What it does

- Three undefined utilities are replaced:
  - `change-role-dialog.tsx:34`: `bg-lax-surface-2` becomes `bg-lax-sunken`.
  - `send-offer-dialog.tsx:130` and `dispute-allocation-card.tsx:194`: `text-staff-success` becomes `text-staff-success-fg`.

  These are the plan's exact tokens.
- `apps/web/scripts/check-colour-utilities.mjs` loads Bid's own Tailwind design system from `globals.css` and scans `src` with Tailwind's oxide scanner. It fails on any colour utility that compiles to no CSS.
- The check is wired into `apps/web` `lint`, with its own `node --test`.
- Results: `node scripts/check-colour-utilities.mjs` passes on this branch alone and with all twelve PRs merged, and its tests pass (3/3).

## Findings

No blocking findings.

- Nit: `@tailwindcss/node`'s `__unstable__loadDesignSystem` is an unstable API. Because `^4.2.2` allows minor upgrades, pin the version exactly, or note in the script that a Tailwind upgrade must re-run it.
- Nit: the `PENDING_FIXES` entry for `sale-format-icon.tsx: text-brand-600` goes stale once #1591 lands. Remove it then, as its own comment says.
- Nit: the check covers `apps/web/src` only. Shared packages rendered by Bid (`packages/ui`, `packages/staff-ui`) are not scanned. That is enough for TCM-28, but worth a follow-up.

## Tests

The tests use the real design system, with positive, negative and false-positive cases. That is the lowest useful layer.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
