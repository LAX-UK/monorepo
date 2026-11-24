Verdict: SHIP

# Review of PR #1673: Bid shell and navigation labels in sentence case (TCM-14, CSW-108)

Reviewed head: branch `fix/web-sentence-case-shell`, against `origin/main` at `d2b232569`.

## Plan and audit match

- This is plan 3.3, PR 1, the Bid web slice for the shell and navigation. Both rows' named sources are fixed at the source: `sidebar-nav-classes.ts:34` (TCM-14 and CSW-108) and `auth-link-classes.ts:10` (CSW-108).
- The diff only removes `uppercase` and caps tracking: `tracking-[0.08em|0.16em|0.18em]` and `tracking-[var(--text-label-caps-tracking,…)]`. In the `.skip-link` CSS, it removes `text-transform: uppercase; letter-spacing: 0.2em`.
- Size and weight are untouched: `text-[10px]`, `text-[0.65rem]` and the skip link's `font-weight: 700` stay. That keeps 3.3 PRs 3 and 4 separate, as the plan orders them.
- The text-only Bid lockup and OG images keep their capitals on purpose. The logo isn't touched. The fonts are Montserrat and Outfit only.
- The changed strings already read correctly as written: "Organisation onboarding", "Settings", "Pinned", "Comfortable", "Compact", "Dark mode", "Display settings" and "Skip to main content". So this gives sentence-case nav, as the owner rules ask.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2` on `components/layout`, `components/task`, `components/workspace`, `lib/layout` and `lib/auth`: 104 files, 581 tests pass.
- I restored `main`'s `sidebar-nav-classes.ts` and `tokens-motion.css`. 2 of the 4 new tests then fail, so the check bites.
- `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 10 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:compositor`, `lint:brand-name`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:staff-legacy-shell`, `lint:client-copy`, `lint:web-barrel-imports`, `lint:test-mocks`, `lint:deps`, `lint:client-boundary`, `lint:layers`: all pass.

## Screenshots (independent)

I built a specimen from the exact class strings read out of the PR's sources, styled with Bid web's `globals.css` compiled with Tailwind 4, plus the self-hosted Outfit and Montserrat. It shows:
- the task title,
- the phone eyebrow above an h1,
- "Pinned" and a sidebar group button,
- the density radios,
- "Dark mode",
- the skip link in its shown look.

I shot it in Chromium at 1280px and 375px, light and dark. All labels read as written, and boxes, borders and fills are unchanged. The skip link stays on the primary fill in both themes: ink on light, paper on dark. There's no horizontal overflow at 375px (0px). The screenshots aren't committed. I didn't shoot the real pages signed in, which is the same limit the PR states.

## Should fix (non-blocking)

1. **Two copies of the sentence-case rule are drifting apart.** The new `apps/web/src/test/label-case.ts` re-implements `packages/ui/src/test/label-case.ts`, which #1669 and #1671 add, with a different regex. The web copy also flags `tracking-[Npx]` and quote-delimited classes, and it adds a CSS scan. The kit copy doesn't do either. That leaves one house rule with two definitions that already disagree: a `tracking-[1px]` passes the kit test but fails the web one. The plan's last 3.3 PR 1 slice adds the sentence-case lint. That slice should take one shared rule, for example a small `scripts/` or shared test-util module that both test helpers import, or the lint itself, and drop the two copies. Please name that in the follow-up so it isn't lost.
2. `CAPS_CSS` only catches `letter-spacing: 0.Nem`. A `letter-spacing: 0.1rem` or `2px` caps style in CSS would slip through. That's minor while the scan covers only one CSS file.

## Notes

- The source scan covers a fixed list of 8 files. That fits this family slice. Repo-wide coverage is the lint's job, in the final slice.
- `sidebarGroupHeaderClassName()`, `StaffSidebarPinnedRecents` and `AUTH_LABEL_LINK` have no page callers today, as the body says, so they don't change any page.

## Overlap with open PRs (#1657 to #1669)

- No shared files. I checked `git merge-tree` against #1661, #1663, #1665, #1667 and #1669, and against #1671 and #1674: all merge cleanly.
