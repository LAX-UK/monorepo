Verdict: SHIP

# Review: PR #1642, Bid's public ink, muted text and status colours alias the LAX system (TCM-4, TCM-5)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 3.2 (One shared palette), PR 2: "Each app plus hosted-auth: status, ink and muted aliases (TCM-4, TCM-5). One app per PR." This is the Bid web PR.
- Audit rows: TCM-4 and TCM-5, for Bid web's public pages.
- Head reviewed: `23d938d5` on `fix/web-lax-palette-aliases`, one commit.
  - It was stacked on `fix/ui-read-css-color` (#1624). #1624 has since been squash-merged (`1b997fdf`), and the PR now targets `main`.
  - It merges cleanly with current `main` (`5e92f591`).
- I reviewed this on my own and ran the gates below. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 5 files (+43/−14):
  - two CSS token files;
  - the header lockup class;
  - two tests.

## Owner rules

- **Bid stays navy: yes.** No accent token changes. Computed on `/contact`, `--color-product-accent` is `#091f5b` in light and `color-mix(in srgb,#091f5b 45%,white)` in dark, the same before and after.
- **The logo doesn't change: verified.** The computed lockup colour in dark is `rgb(242, 241, 223)`, the light cream, before and after. In light it moves with the ink, from `#1a1c1c` to `#181a1a`, as it always has.
  - The new `--color-logo-ink` is declared in the root `@theme`, which is not `inline`, so `text-logo-ink` compiles to `color: var(--color-logo-ink)`. The dark override in `tokens-dark.css` therefore applies.
  - The hero-pending header block re-declares it, since a root-computed alias wouldn't follow that block's `--color-on-surface`.
- **No unintended visible change: verified with real pages, before and after.**
  - Both sides are a `next build` plus `next start` of Bid web: the base branch (`5710aa49`) against this head.
  - Pages: `/`, `/sales`, `/about`, `/sell`, `/faq`, `/contact` (submitted empty so its error summary and inline errors show), `/results`, `/artists`, and the 404 page.
  - Each page was shot in light and dark at 375px and 1280px, full page, with motion off, with Playwright. That's 36 pairs.
  - No API ran in this environment, so `/`, `/sales`, `/results` and `/artists` render their "Something went wrong" state inside the real header and footer. `/about`, `/sell`, `/faq`, `/contact` and the 404 page render fully.
  - Every pair is the same size, so there's no layout shift. 0.07% to 6.0% of pixels differ. Every top-changed colour pair is one of the intended token moves:
    - dark ink: `#f2f1df` → `#ededeb`;
    - dark muted: `#c9c5bc` → `#a4a7a7`;
    - light muted: `#525252` → `#5b5e5e`;
    - and their anti-aliased edges.
  - No surface, border, accent or image pixel moved.
  - Side-by-side images (before on the left, after on the right) are in `review-shots/pr1642/`. There are 16, for `sell`, `contact`, `faq` and `home` in light and dark at 375px and 1280px. The per-pair numbers for all 36 are in `pixel-diff.txt`.

## Contrast (WCAG 2.1 AA)

I walked every visible text element in all 36 states: 2,044 text elements on each side. I blended each one's computed colour onto its effective opaque background. **0 elements fall below AA, before or after.**

Token pairs, worked out by hand:

| Scheme | Pair | Before | After |
|---|---|---|---|
| light | ink on white | 17.12 | 17.48 |
| light | muted on white | 7.81 | 6.55 |
| light | muted on `surface-container-highest` #e2e2e2 | 6.03 | 5.05 |
| light | error text on white | 6.46 | 6.57 |
| light | error text on error container #ffdad6 | 5.00 | 5.09 |
| light | white on error / success fill | 6.46 / 5.39 | 6.57 / 6.58 |
| dark | ink on background #121414 | 16.22 | 15.77 |
| dark | muted on background | 10.74 | 7.63 |
| dark | muted on `surface-container` #333534 | 7.18 | 5.10 |
| dark | muted on `surface-container-high` #383a39 | 6.66 | 4.73 |
| dark | muted on `surface-container-highest` #3e403f | 6.07 | **4.31** |
| dark | error text on background | 10.89 | 9.43 |
| dark | `on-error` #690005 on error fill | 7.72 | 6.68 |
| dark | `on-success` #0d1117 on success fill | 9.82 | 10.81 |

## Findings

1. **No blocker found.**
   - The change is the convergence the plan describes ("Near-identical reds, blacks and greys converge").
   - The aliases are the documented lax-system role tokens, so Bid's public pages, its workspace and Bid admin now draw one ink.
   - The tests pin the four aliases in light, that dark mode has no override except error, and the lockup's cream in dark.
2. **Most visible change: dark muted text gets noticeably dimmer, which is intended.** It goes from `#c9c5bc` (warm) to `#a4a7a7` (neutral), from 10.7:1 to 7.6:1 on the page. The before/after pairs (`sell-dark-*`, `faq-dark-*`) show it clearly. Dark headings also move from cream to a neutral off-white.
   - Both moves are exactly what TCM-5 asks for: "one ink and one muted value per scheme from lax-system".
   - The owner should know this is the part people will notice in dark mode.
3. **Watch: dark muted text on `surface-container-highest` is 4.31:1, below AA for small text.**
   - I found no Bid public element today that sets `text-on-surface-variant` on `bg-surface-container-highest`, and the page audit found no failure.
   - The tightest real pair is the bid-history drawer's `text-xs` muted digits on `bg-surface-container-high`, at 4.73:1. That passes.
   - This is a lax-system property. The workspace already had the same value. So it's a note for the 3.2 docs PR (TCM-31), not a change for this PR: "muted text needs `surface-container-high` or lighter in dark".
4. **Nit.** `[data-workspace-shell]` (`globals.css:565,567`) still sets `--color-on-surface: var(--lax-fg)` and `--color-on-surface-variant: var(--lax-muted)`. Those now equal the root values. They're harmless, but they could go, with a comment that the root already aliases them. Keep `--color-foreground` there.
5. **Nit.** In light there are still two reds, by design:
   - `--color-error` is `--lax-danger` `#b42318`, for fills and icons.
   - The kit form errors on `/contact` use `--lax-danger-fg` `#a8261b`, for text. That colour is unchanged before and after.

   This matches TCM-4's fix ("`--lax-danger`/`--lax-danger-fg`"). Text-coloured `text-error` uses read 6.57:1, which is fine.
6. **Stripe Connect.** `--color-on-surface` and `--color-error` are now `light-dark()` strings. Bid's Connect appearance reads them through `readCssColor` from #1624, which is already on `main`, so Stripe still gets hex.

## Gates I ran (head `23d938d5`)

- `apps/web`:
  - `tsc --noEmit` is clean.
  - `vitest run --maxWorkers=2` over `src/app`, `src/components/layout`, `src/styles`, `src/lib/connect` and `src/components/connect`: 123 files and 732 tests passed.
  - `next build` passes, on both base and head.
  - `lint` passes (biome, colour utilities and the other app checks).
- `biome check` on the changed files: clean.
- Root guardrails, all passing: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-boundary`, `lint:bid-public-kit`, `lint:staff-legacy-shell`, `lint:brand-name`, `lint:test-mocks`, `lint:compositor`, `lint:client-copy`, `lint:datetime`.
- Screenshots and contrast: see above. The full-resolution PNGs were checked by script and by eye. Only the JPEG side-by-sides are committed.

## Merge notes

- Merges cleanly with current `main`, which now includes #1621, #1622 and #1624.

## Conflict resolution

#1624, the base of this stack, was squash-merged into `main` as 1b997fdf. I merged `origin/main` (5e92f591) into `fix/web-lax-palette-aliases`, producing merge commit 84a781e0. There was no rebase and no force push.

- **Conflicts:** none. Git merged without any conflicts.
- **#1624's files:** `packages/ui/src/lib/read-css-color*`, `apps/web/src/lib/connect/use-connect-appearance.ts`, the Account payout card and the shop-portal payout panel. Each one now matches `main` byte for byte, so it is main's version.
- **What the PR now changes:** `git diff origin/main` shows only the PR's own 5 files:
  - `apps/web/src/app/globals.css`
  - `apps/web/src/styles/tokens-dark.css`
  - `apps/web/src/app/lax-system-tokens.test.ts`
  - `bid-header-lockup.tsx`
  - `site-header.test.tsx`
- **Checks after the merge**, all passing:
  - `apps/web`, affected tests: `vitest run --maxWorkers=2 src/app/lax-system-tokens.test.ts src/components/layout src/lib/connect src/components/connect` ran 72 files and 467 tests.
  - `apps/web`: `tsc --noEmit`, `next build` and `check-colour-utilities`.
  - Guardrails: `lint:ui-guardrails`, `lint:compositor`, `lint:brand-name`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:client-copy` and `ci:shop-architecture`.
