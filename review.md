Verdict: FIX FIRST

# Review: PR #1641, Tailwind's transition default and the kit's durations read the LAX motion tokens (TCM-20)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 3.4 (Motion and reduced motion), PR 2: "`@auction/ui`: the Tailwind duration and easing map, and the literals replaced in the kits (TCM-20 kits). Apps follow in one PR each."
- Audit row: TCM-20. This PR covers the `@auction/ui` part only (see finding 3).
- Head reviewed: `f79cee7b` on `feat/ui-motion-token-map` (2 commits). Base `main` at `e6d97e6c`. It merges cleanly with `main`.
- I reviewed this on my own and ran the gates below. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 11 files (+83/−10), all in `packages/ui`:
  - the theme mapping in `lax/theme.css`, plus one `@utility duration-lax-enter`;
  - nine component class strings;
  - a new source-scan test, `lax/motion-literals.test.ts`.

## Owner rules

- **Lenis untouched: yes.** No file under `packages/marketing-ui/src/motion/` changes, and nothing touches `lenis-engine.ts` or its options.
- **Motion in CSS only: yes.** No JavaScript animation is added. The only runtime change is two theme custom properties and one CSS utility.
- **No unintended visible change: verified.** I compiled Bid web's real `globals.css` (Tailwind 4, `@tailwindcss/postcss`) on `main` and on this head, then diffed the formatted output. Only three things in the motion area differ:
  - `--default-transition-duration: 150ms` becomes `var(--lax-motion-hover)`, which lax-system sets to 150ms at `:root`, so the value is the same.
  - `--default-transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1)` becomes `var(--lax-ease-out)`, which is `cubic-bezier(0.2, 0, 0, 1)`. This is the one intended change: the plan asks to "map Tailwind's default duration and easing to `--lax-motion-*`", and the visible-change line lists "Timings align".
  - `.duration-lax-enter` and `.motion-safe:duration-lax-enter` are new, and both set `var(--lax-motion-enter)`, which is 200ms. The two sites that use them (accordion chevron, KPI tile) were `duration-200`, so they keep the same speed.
  - No colour, radius, shadow or font changes. Still screenshots can't show an easing curve, so the CSS diff is the evidence. It matches the PR's own computed-style check.
- All five apps that import `@auction/ui/lax-theme.css` (Bid web, Shop, lax.art, Account and LAX Admin) import `@auction/branding/lax-system.css` before it, so `--lax-motion-hover` and `--lax-ease-out` always resolve. No app is left with an undefined `var()`, which would have given a 0s transition.

## Findings

1. **Blocker: the new literal scan matches prose and fails once #1644 lands.** The regex in `motion-literals.test.ts` scans the whole file text, comments included. For example, `ease-out` matches the words "the LAX ease-out" in a doc comment.
   - I merged this head with #1644 (`feat/ui-progress-bar`) and #1645 (`feat/ui-live-dot-skeleton`) in a scratch worktree. Git reports no conflicts, but `vitest run src/lax/motion-literals.test.ts` fails:

     ```
     FAIL  kit motion literals > names durations and easings as LAX tokens …
     + "lax/progress-bar.tsx: ease-out",
     ```

     The match is #1644's doc comment, "It moves over the enter duration on the LAX ease-out, and not at all under…". It isn't a class.
   - Both PRs are green on their own, so whichever merges second turns `main` red, unless CI runs on the merged result.
   - The fix belongs in this PR, because the test can't tell a comment from a class:
     - Strip `/* … */` and `// …` comments before matching, for example `text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")`.
     - Or only match inside string and template literals.
     - I tried the first option on the same merged tree, as a scratch edit that was then reverted: the test passes, 3 of 3.
   - Add a case to "finds a literal when one is there" that shows `// the LAX ease-out` is **not** flagged.
   - (#1644 could also reword its comment. But the next comment that says "ease-out" would break the test again.)
2. **Note: the default duration resolves at the root, so staff's faster hover token isn't used. This is not a regression.** `packages/staff-ui/src/theme.css:399` sets `--lax-motion-hover: 100ms` in the staff scope. Tailwind writes `--default-transition-duration: var(--lax-motion-hover)` on `:root`, so the value is fixed at 150ms there and inherited. A bare `transition-*` inside the staff shell still runs at 150ms, not 100ms.
   - That is what `main` does today, and the PR body says so. So it meets "no unintended visible change".
   - It does mean the kit's durations don't yet follow the staff token. If the staff scope should get 100ms, it needs a later, deliberate visible change: re-declare `--default-transition-duration: var(--lax-motion-hover)` in the staff scope. Worth a line in the motion doc, so nobody assumes it already works.
3. **Scope: TCM-20 is only partly closed. This is a follow-up, not a blocker.** The plan says "the literals replaced in the kits" (plural). `@auction/staff-ui` still has literal durations and easings, which the audit counts as 14. Examples:
   - `data-table.tsx:896` (`duration-100`)
   - `sidebar-nav.tsx:80`, `image-gallery.tsx:89` and `nav-scroll-area.tsx:22` (`duration-150`)
   - `file-dropzone.tsx:87` (`duration-150 ease-out`)
   - `staff-shell.tsx:148`, `checklist.tsx:34`, `progress-bar.tsx:48` and `upload-queue.tsx:86` (`duration-200 ease-out`)
   - `theme.css:410`

   `@auction/marketing-ui` has its own literals too. The PR body says these follow later, but it calls them "apps", and they're kits. They need their own PR, and TCM-20 shouldn't be marked closed until they land. Once they do, `motion-literals.test.ts` (with the comment fix) could scan all three kits.
4. **Test design, nit.** The test reads `join(process.cwd(), "src")`, so it only passes when vitest runs from `packages/ui`. Running it from the repo root, or through a root workspace config, would scan the wrong folder. `fileURLToPath(new URL("..", import.meta.url))` ties it to the test's own location.
5. **Clean design.** One mapping in the theme that every app already imports, and one named utility for the one other duration. The class strings get shorter, so route JavaScript shrinks; the second commit exists to keep `check:route-js-budget` green. Having the kit theme own the Tailwind names while lax-system owns the values is the layering the theme file's header describes.
6. **Accessibility.** Reduced motion is unchanged here. The two `motion-safe:` sites keep their guard, and the token-level reduced-motion switch is #1643's job. The two PRs merge cleanly. Once both land, setting the tokens to zero under `prefers-reduced-motion` also reaches every bare `transition-*` through this mapping, which is what the plan wants.

## Gates I ran (head `f79cee7b`)

- `packages/ui`: `vitest run --maxWorkers=2` passes, with 91 files and 833 tests (including the 3 new ones). `tsc --noEmit` is clean. `biome check packages/ui` is clean.
- Compiled CSS diff of Bid web, `main` vs head: see "Owner rules" above.
- Merged with #1644 and #1645 in a scratch worktree: `motion-literals.test.ts` fails (finding 1).
- `apps/web` `next build` on this head: passes (compiled with the usual warnings only). `packages/ui` and its dependencies were rebuilt from this head first.
- Root guardrails, all passing: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:client-boundary`, `lint:compositor`, `lint:bid-public-kit`, `lint:staff-legacy-shell`, `lint:brand-name`, `lint:test-mocks`, `lint:route-js-budget`.

## To ship

- Make `motion-literals.test.ts` ignore comments, and add the negative case (finding 1). Then this is SHIP.
- Follow-ups: the `@auction/staff-ui` and `@auction/marketing-ui` literals (finding 3), the staff-scope hover duration decision (finding 2), and the test's path (finding 4).

## Merge notes

- Merges cleanly with `main`, #1643, #1644 and #1645. The textual merge with #1644 is clean, but its test fails (finding 1).

## Fixes after review

Head after fixes: `3e72a901` on `feat/ui-motion-token-map`. One normal commit on top of `f79cee7b`, no force push. It touches only `packages/ui/src/lax/motion-literals.test.ts` and `docs/design/motion.md`. No component, CSS or runtime code changes, so the PR's no-visible-change evidence (0 differing pixels across 20 pairs, one computed easing change) still stands, and no new screenshots are needed.

1. **Blocker, the scan matches prose: fixed.**
   - `motion-literals.test.ts` now strips `/* … */` and `// …` comments before matching. The line-comment pattern is `(^|[^:])\/\/.*$`, so `https://` in a string is left alone.
   - A new case, "ignores the words in comments, but not in a class next to one", feeds it #1644's doc comment ("…on the LAX ease-out…"), a `// the LAX ease-out` line, a URL with a trailing `// duration-150`, and a real `duration-200` class with a trailing comment. Only `duration-200` is reported.
   - Checked against #1644: I merged `origin/feat/ui-progress-bar` (`20b1b7ee`) into this head without committing, ran the test (4 of 4 pass), then aborted the merge.
2. **Note, staff hover duration: documented.** `docs/design/motion.md` has a new paragraph under the token table:
   - the bare `transition-*` default reads `--lax-motion-hover` and `--lax-ease-out`;
   - Tailwind declares it on `:root`, so inside the staff scope it's still 150ms, not 100ms;
   - giving staff its own default means re-declaring it in the staff scope, which is a visible change of its own.
   - Behaviour is unchanged, so nothing is visible.
3. **Scope, `@auction/staff-ui` and `@auction/marketing-ui` literals: not in this PR.** It stays a follow-up, and TCM-20 isn't closed until it lands. This fix is limited to the review's "to ship" item.
4. **Nit, test path: fixed.** `SRC` is now `join(import.meta.dirname, "..")`, as `src/time/chip-slot-css.test.ts` already does. It passes from `packages/ui` and from the repo root (`vitest run --root packages/ui …`): 4 of 4 both ways.
   - I tried `fileURLToPath(new URL("..", import.meta.url))` first. Under the kit's jsdom environment `import.meta.url` isn't a `file:` URL, so it threw.

### Gates after the fixes

| Check | Result |
|---|---|
| `packages/ui`: `vitest run --maxWorkers=2` | 91 files, 834 tests pass (1 new) |
| `packages/ui`: `tsc --noEmit` | clean |
| `turbo build --filter=@auction/ui` | pass |
| `motion-literals.test.ts` with #1644 merged (scratch, not committed) | 4 of 4 pass |
| `lint:ui-guardrails`, `lint:compositor`, `lint:brand-name`, `lint:deps`, `lint:web-guardrails`, `lint:bid-public-kit` | pass |
| `biome check` on the test (pre-commit) | clean |
| `git merge-tree` with `origin/main` | clean |

Lenis, colours, fonts and the logo are untouched.

## Final recheck
Verdict: SHIP

Rechecked on 23 Nov 2026 at head `3e72a901` (`feat/ui-motion-token-map`), merged locally with current `main` (`dde38e4e`). Nothing on the PR branch was changed.

- **Blocker (the literal scan matched prose): fixed.** Since `f79cee7b`, the only commit is `3e72a901`, and it touches only `packages/ui/src/lax/motion-literals.test.ts` and `docs/design/motion.md`.
  - The scan now strips `/* … */` and `// …` comments; the `(^|[^:])` guard leaves URLs alone.
  - The new negative case covers #1644's comment, a `//` line, a URL and a real class beside a comment.
  - No component or CSS changed, so the review's compiled-CSS evidence (one intended easing change, durations unchanged, no colour, radius, shadow or font change) and the PR's 0-pixel screenshot pairs still stand.
- **Nit (test path): fixed.** It uses `import.meta.dirname`.
- **Note (staff hover duration): documented** in `docs/design/motion.md`. Behaviour is unchanged.
- **Merged with current `main` (which now includes #1623's `packages/ui` additions and a `theme.css` change):**
  - The auto-merge is clean.
  - `motion-literals.test.ts`: 4 of 4 pass.
  - The full `packages/ui` suite: 96 files, 863 tests pass.
  - `tsc --noEmit` is clean.
  - So nothing that landed on `main` since the review trips the new scan.
- **Owner rules:** Lenis untouched; no file under `packages/marketing-ui/src/motion/` changes. Motion stays CSS-only. No colour changes, so contrast is unchanged.
- **CI:** all 38 checks on `3e72a901` succeeded or were skipped by path filter. That includes `ci-result`, `build`, `test`, `static-checks`, `ui-chromium`, the 8 web vitest shards and all three browser-gate jobs.
- **Mergeable:** `git merge-tree` with `dde38e4e` is clean. The PR's recorded base is still `e6d97e6c`, but GitHub's merge-ref CI ran green.

Non-blocking follow-ups, unchanged: the `@auction/staff-ui` and `@auction/marketing-ui` literals (TCM-20 stays open until they land), and the staff-scope hover default decision.
