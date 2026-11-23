Verdict: SHIP

# Review: PR #1621, declare each product accent once as a CSS primitive (TCM-8)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 3.2 (One shared palette), PR 1: "branding: accent primitives in `brand-primitives.css` from `PRODUCT_ACCENTS*` (TCM-8). No visible change." Wave 3, first PR.
- Audit row: TCM-8 (`type-colour-motion.md:20`). Its fix asks for `--brand-accent-{bid,shop,account}`, their `-on-dark` values and Account's `-cta-on-dark`, generated from `PRODUCT_ACCENTS*`.
- Head reviewed: `b081e94a` on `feat/branding-accent-primitives`. Merge base `b7ed45a8`; `main` is one commit ahead (#1609, staff-ui only) and the PR merges cleanly.
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 4 files, all in `packages/branding` (+101/−3).

## Findings

1. **It does what the plan PR says, no more.** The seven primitives match TCM-8's fix exactly: Bid navy, Shop aubergine and Account teal, each with an on-dark value, plus `--brand-accent-account-cta-on-dark` for the #14b8a6 teal that TCM-8 calls undeclared. lax.art gets none, so it stays on ink. `--brand-midnight` and `--brand-midnight-on-dark` become `var()` aliases, so every current reader keeps working: staff-ui `--color-staff-accent`, Account's `--color-product-bid` and `scripts/ci/verify-account-theme.test.mjs`. No app literal is touched. The PR says so, and adopting the primitives is left to later PRs. The owner rules hold: one accent per product, navy for Bid only, teal for Account only. No font, logo or Lenis change.
2. **No visible change: verified.** I compiled each app's real CSS entry with Tailwind 4 on the merge base and on this branch: Bid web and Bid admin (`apps/web` `globals.css`), Shop (all 14 stylesheets its layout imports), lax.art (`base.css` and `footer.css`), LAX Account (`globals.css`) and LAX Admin (`globals.css`).
   - Compiled diff: in every app, the only change is the `:root` block (two lines become nine).
   - Chromium: I resolved every existing custom property in three places: on `:root`, inside `[data-workspace-shell]` and inside a staff container. I did this for all five apps, in light (`html`) and dark (`html.dark`), at 375px and 1280px. 30,528 resolutions, **0 differ**.
   - Screenshots: I captured a swatch page painting every existing token, 20 pairs (5 apps × light/dark × 375/1280). **All 20 are byte-identical.**
   - Hosted sign-in is unaffected. `packages/auth/src/hosted-auth/tokens.ts` is not changed, and its literals now have a drift test (finding 4).
3. **Contrast.** No existing colour moves, so contrast is the same as on main. The new pair is tested: obsidian on #14b8a6 is 8.4:1, and the button stands 3:1 or more off Account's dark page (`brand-identity.test.ts`).
4. **The tests are at the right level.** Each primitive equals its TS constant. Each accent literal appears exactly once in the file. There is no `--brand-accent-art`. The midnight names stay aliases. `hosted-auth-assets.test.ts` pins `HOSTED_AUTH_TOKENS.accent`, `accentOnDark`, `ctaOnDark`, `productBid*` and `productShop*` to the branding values. Hosted sign-in can't import `@auction/branding`, so this drift test is what keeps those copies honest.
5. **Nit, earlier than this PR:** `packages/auth/src/hosted-auth/tokens.ts:6` says `packages/branding/tests/tokens.test.ts` guards these literals. That file doesn't exist. The guard is now `tests/hosted-auth-assets.test.ts` ("hosted auth accents"). One line to fix here or in the next hosted-auth PR (3.2 PR 3).
6. **Nit:** `ACCOUNT_CTA_ON_DARK` is a lone export beside the `PRODUCT_ACCENTS*` maps. That's fine while Account is the only product with a separate dark button colour. If another product gets one, make it a map like the others.

## Gates I ran

- `packages/branding`: `tsc --noEmit` passes, `build` passes, `vitest run --maxWorkers=2` gives 14 files and 360 tests passed.
- Consumers that parse `brand-primitives.css`, all passing:
  - `apps/web`: `lax-system-tokens.test.ts` and the 8 `css-token-contrast` suites (9 files, 171 tests).
  - `apps/art`: `field-border-contrast.test.ts`.
  - `packages/auth`: hosted-auth suites (30 files, 395 tests).
- Guardrails, all PASS on the branch: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `ci:shop-architecture` (includes the Account, Art and Shop theme contracts), `ci:identity-boundary`, `ci:identity-extractability`, and `biome check .`.
- PR CI: mergeable, clean.
- Not run: the live apps (they need their back ends). The compiled-CSS comparison above covers what this PR can change.

## Across the four PRs (#1621, #1622, #1623, #1624)

- All four merge onto `main` together with no conflicts. On the combined tree, branding has 386 tests passing and ui has 853, `tsc` is clean for both, LAX Account `next build` passes, and every lint passes except #1623's `lint:client-boundary` (see that review).
- This PR shares no file with the others. #1622 also edits `packages/branding`, but different files.
- Merge order: #1622 → #1623 (once fixed) → #1621 → #1624. That keeps the plan's wave order: wave 2 kit, then wave 3 tokens. This PR and #1624 depend on nothing else, so either can go earlier without harm.
