Verdict: SHIP

# Review: PR #1624, Stripe Connect reads theme colours as resolved hex (3.2 PR 2 prerequisite)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 3.2 (One shared palette). This isn't a numbered plan PR. It is the code change PR 2 needs ("Each app plus hosted-auth: status, ink and muted aliases (TCM-4, TCM-5)"), so that the aliases don't hand Stripe's embedded forms a `light-dark()` string.
- Audit rows: none closed. It enables TCM-4 and TCM-5.
- Head reviewed: `5710aa49` on `fix/ui-read-css-color`. Merge base `b7ed45a8`. It merges cleanly with `main`.
- I reviewed this on my own. I ran every gate and checked the helper against real compiled CSS in Chromium. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 6 files (+125/−27):
  - the new `@auction/ui/lib/read-css-color` and its test;
  - three callers: Bid web `use-connect-appearance.ts`, Account `payout-account-card.client.tsx`, and shop-portal `payout-account-panel.client.tsx`, which lax.art and Shop use.

## Findings

1. **The premise is real and the fix is the right size.** I simulated the 3.2 PR 2 alias (`--color-on-surface: var(--lax-fg)` on the root) on the compiled CSS of Account, Bid web, lax.art and Shop.
   - The raw read the old code did returns `light-dark(#181a1a, #ededeb)`, which Stripe's `appearance.variables` can't parse.
   - `readCssColor` returns `#181a1a` in light and `#ededeb` in dark in all four apps. Each app sets `color-scheme` on `html` and `html.dark`, and the probe inherits it.
   - Three copies of the raw read become one helper with the same call shape. That's DRY and the interface stays narrow.
2. **No visible change today: verified.** I compiled the real CSS (Tailwind 4) of Account, Bid web, lax.art and Shop. In Chromium, in light and dark, I compared every property these widgets read: old raw value against `readCssColor`.
   - Every pair is the same colour. The only textual difference is that the helper always writes six-digit hex (`#fff` becomes `#ffffff`, `#000` becomes `#000000`), which Stripe treats the same.
   - Values match the PR body: Account dark `#2dd4bf`, `#f2f1df`, `#1a1c1c`, `#ffb4ab`; Bid web dark `#f6f4ee`, `#333534`, `#121414`, `#f2f1df`, `#ffb4ab`.
   - Product accents are unchanged: Account's Stripe primary stays teal, and Bid and Shop stay on ink. That fits one accent per product.
   - The live Stripe iframe wasn't opened. It needs a test Connect account, and the values it receives are the same colours as on main.
3. **The tests cover the parse and the fallbacks.** `rgbToHex` accepts comma and space syntax and opaque `rgba`. It rejects translucent values, `light-dark()`, `oklch()` and the empty string. `readCssColor` covers an unset property, an unresolvable colour, the resolved path and probe cleanup. jsdom can't resolve `var()`, so the resolved path is mocked. The Chromium check in finding 1 covers the real path.
4. **Earlier than this PR, nit.** Bid's Connect components render inside `[data-workspace-shell]`, which re-points `--color-surface-container` and `--color-on-surface` to LAX tokens (`apps/web/src/app/globals.css:548-564`). The old read and the new helper both read from `document.documentElement`, so Stripe gets Bid's public-page values, not the shell's. In dark that's `#333534` against the shell's `#141616` sunken surface. Not a regression. If 3.2 PR 2 wants Stripe to match the shell exactly, an optional `from?: Element` parameter (the probe appended there) is the small extension. Worth deciding in that PR.
5. **Nit.** The probe is appended to `<html>`, outside `<body>`, for one synchronous read and then removed. That's harmless (`hidden`, removed in `finally`), and it keeps the root's scheme. A one-line comment on why it isn't `body` would help the next reader.
6. **Nit.** The fallback literals stay in the callers, including Account's teal `#0f766e` (`payout-account-card.client.tsx`), which TCM-8 lists as a copied accent. Once #1621 lands, these fallbacks can come from `PRODUCT_ACCENTS`, or be dropped, since the property is always set. That's follow-up work, not this PR's.

## Gates I ran

- `packages/ui`: `tsc --noEmit` passes, `build` passes, `vitest run --maxWorkers=2` gives 91 files and 837 tests passed.
- `packages/shop-portal`: `tsc --noEmit` passes, `vitest run --maxWorkers=2` gives 21 tests passed.
- `apps/account`: `tsc --noEmit` passes, `vitest run --maxWorkers=2 src/components/selling` gives 13 tests passed.
- `apps/web`: `tsc --noEmit` passes, `vitest run --maxWorkers=2 src/components/connect src/lib/connect` gives 72 tests passed.
- Guardrails, all PASS on the branch: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `ci:shop-architecture`, `ci:identity-boundary`, `ci:identity-extractability`, and `biome check .`.
- PR CI: `ci-result`, `static-checks`, `build`, `test`, `ui-chromium`, every `web vitest` shard, `art-browser-gates` and `account-browser-gates` pass. `browser-gates` was still running when I checked.
- LAX Account `next build` passes on the combined tree of all four PRs.

## Across the four PRs (#1621, #1622, #1623, #1624)

- All four merge onto `main` together with no conflicts. This PR and #1623 both add `exports` to `packages/ui/package.json`, in different places, and the merge is clean.
- Combined tree: branding has 386 tests passing and ui has 853, `tsc` is clean, and LAX Account builds. The only failing lint is #1623's `lint:client-boundary`.
- Merge order: **#1622 → #1623 (once fixed) → #1621 → #1624.** This PR depends on nothing else and can go at any time. It has to land before any 3.2 PR 2 alias PR, which the PR says are stacked on it.
