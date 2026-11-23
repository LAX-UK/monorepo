Verdict: SHIP

# Review: #1637 fix(auth): the hosted sign-in's text and status colours are the LAX system's (TCM-4, TCM-5)

Reviewed head `c8889de4` against `main` (`e6d97e6c`). Plan: phase-4 fix plan §3.2, PR 2 (hosted-auth). Audit rows: TCM-4, TCM-5.

## Summary

- `HOSTED_AUTH_TOKENS` now carries the values of `--lax-fg`, `--lax-muted`, `--lax-danger` / `--lax-danger-fg` and `--lax-success-fg`.
- Two inline literals in `styles.ts` become named tokens.
- `ink` (#191919) stays for links, so the existing link contract holds.
- The asset version is bumped as `policy.ts` requires.
- A branding-side test keeps the copies equal to `lax-system.css`.

Scope matches the plan row.

## Verified

- **Diff:** 5 files. Lockups and product marks are SVG images, so their CSS colour can't change them. Accent, dark CTA, ring, field edge and fonts are unchanged.
- **Drift guard:** `packages/branding/tests/hosted-auth-palette.test.ts` parses `light-dark()` pairs from `lax-system.css` and compares them with the hosted tokens. It would catch a future change to the LAX tokens.
- **Contrast (AA), recomputed:**

  | Pair | Ratio |
  |---|---|
  | text #181a1a on #fff | 17.48 |
  | dark text #ededeb on #121414 | 15.77 |
  | muted #5b5e5e on #eee | 5.64 |
  | dark muted #a4a7a7 on #333534 | 5.10 |
  | dark error #f6a49c on #1a1c1c | 8.73 |
  | dark success #86d59a on #1a1c1c | 9.78 |
  | light success #1b6b2f on #eee | 5.67 (was 4.38, a fail, on `main`) |

  All pass.
- **Brand rules:** the teal accent belongs to LAX Account and is untouched. No font change.

## Commands run (at the PR head)

| Check | Result |
|---|---|
| `packages/auth`: `vitest run --maxWorkers=2` | 66 files, 677 tests pass |
| `packages/branding`: `vitest run --maxWorkers=2` | 15 files, 352 tests pass |
| `apps/auth`: `vitest run --maxWorkers=2` | 137 files pass, 27 skipped (needs the workspace packages built first, as in CI) |
| `turbo typecheck` for `@auction/auth` and `@auction/branding` | clean |
| `node --test scripts/ci/verify-account-theme.test.mjs` | pass |
| `lint:deps`, `lint:ui-guardrails`, `lint:brand-name`, `lint:client-copy` | pass |
| `biome check` on the changed files | clean |

## Should-fix (non-blocking)

1. **Test dependency direction.** The branding test imports `../../auth/src/hosted-auth/tokens.js` by a relative path into another package. `@auction/branding` is the lower layer, so a branding test that reaches into `@auction/auth` source inverts the dependency direction. `lint:deps` doesn't flag it, but it breaks if `auth` moves. Better: put the drift test in `packages/auth`, reading `lax-system.css` through the branding package's published path (a devDependency is fine in a test).
2. **Sequencing with #1626.** The description says "mapped the way LAX Account maps them", but #1626 (Account) isn't on `main` yet. Account still draws #1c170d / #474747 / #ba1a1a / #ffb4ab. Until #1626 lands, the sign-in and the Account pages it returns to differ slightly. They already differed before this PR, so this isn't a regression. Merge #1626 first or close together.

## Nits

- `--color-product-art`, the "lax.art" product *name* text on the destination line (not the logo), moves from #191919 to #181a1a, or from #f2f1df to #ededeb in dark. That's consistent with the text ink. But the screenshots only showed a LAX Bid sign-in, so this line wasn't shown. Add one lax.art sign-in shot to the evidence.
- In dark, links and the ring stay #f2f1df against #ededeb text. That is TCM-31 (§3.2 PR 7).
