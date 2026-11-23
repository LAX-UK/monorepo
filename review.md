Verdict: SHIP

# Review: #1643, branding: editorial motion tokens, old names aliased, reduced motion at token level (TCM-21, CSW-92)

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §3.4, PR 1. Design: `docs/design/motion.md` (MO1, MO13).

## Matches the plan row

The plan row asks for four things: "MO1 editorial tokens, old names aliased, `--motion-duration-fast` defined, and reduced motion zeroed at token level". The PR does each of them and nothing else:

- `--lax-motion-settle` 320ms, `--lax-motion-reveal` 520ms, `--lax-motion-reveal-slow` 900ms and `--lax-ease-decelerate` are added to `lax-system.css` and to the MO1 table in `motion.md`.
- `--motion-duration-md/lg/xl` and `--motion-ease-decelerate` in Bid, Shop and lax.art are now aliases.
- `--motion-duration-fast` is defined as `--lax-motion-hover` (150ms). The rail fell back to 150ms before, so nothing changes.
- One reduced-motion block in `lax-system.css` zeroes the movement durations.

The TCM-21 fix column also says "move the mega-menu to enter/exit tokens". That correctly stays out: the plan gives the mega-menu to PR 3 (TCM-22).

## Old names still work, with no visible change at rest

The test's `BEFORE` table pins every product's `--motion-*` computed value, now including `--motion-duration-fast`, and it passes. I also loaded the old and new `lax-system.css` in Chromium and compared the computed values:

| Case | Movement tokens | `fade`, `pulse` and easings |
|---|---|---|
| no preference | same as main | same |
| `reduce` | `0ms` | kept |
| `reduce` with `force-allow` | same as main | same |
| no preference with `force-reduce` | `0ms` | kept |

The `[data-lax-scheme]` override matches `:root` in every case. With reduced motion off, nothing a person sees changes.

## Reduced motion

- MO13 is honoured: movement is instant, and the ≤150ms fade (`--lax-motion-fade`), the skeleton delay and the pulse token stay. The kit's own reduce rules still decide where a fade replaces a movement and stop loops.
- The in-app switch wins over the OS, which matches `use-reduced-motion.ts` and `view-transition-runtime.ts`. Both set the switch on `document.documentElement`.
- I found no JavaScript that waits for `transitionend` or `animationend`, or reads these tokens with `getComputedStyle`. A 0ms duration therefore can't strand a promise or a state machine.
- CSW-92 (Shop and lax.art had no global rule) is now covered for every element that times itself with tokens.

## Performance

Only CSS custom properties change. No new animation, no layout property, and no JavaScript, so route JS doesn't change.

## Notes (none block)

1. **The comment and the doc overstate the reach.** `lax-system.css` says the staff scope's durations "sit under its blanket rule, which is already instant". `motion.md` says "every movement duration above is `0ms`".
   - But `packages/staff-ui/src/theme.css:394-397` redefines `--lax-motion-*` on `:root:has([data-lax-density="staff"]) :is([data-lax-motion], [data-sonner-toaster])` and on `:root[data-view-transition="admin"]`. Those are portal layers and the admin page transition, outside `[data-staff-ui]`.
   - So under reduced motion they keep their staff values (150/100ms), not 0ms. This isn't a regression, because the kit's per-layer reduce fades still apply there as on main.
   - Fix: reword the comment and the doc line, or add those selectors to the zeroing block.
2. **The 14 declarations are written twice** (the media block and the `force-reduce` block). CSS can't share one block between a media query and an attribute selector, so this is acceptable. The test pins both lists, so they can't drift apart silently.
3. **The test's `systemRoot` slice depends on the exact text** `"[data-lax-scheme],\n:root {"`. If someone reformats that line, the test fails loudly with an empty map, which is safe but cryptic. A comment there would help.

## The three together

- All three branch from the same main (`e6d97e6c`) and touch disjoint files. They merge cleanly in any order (tried 1643→1644→1645, 1645→1644→1643 and 1644→1645→1643).
- They don't conflict in meaning either. #1644's `ProgressBar` and #1645's `.lax-live-dot-pulse` / `.lax-skeleton` read `--lax-motion-enter` and `--lax-motion-pulse`. #1643 zeroes `--lax-motion-enter` under reduced motion and leaves the pulse and skeleton timings alone. The bar also has its own `motion-reduce:transition-none`, and the dot and skeleton have their own reduce rules.
- **Merge order: #1643, then #1644, then #1645.** This puts the tokens first (MO1: "tokens first") and follows the plan's PR numbering (3.4 PR 1, 3, 4). #1644 and #1645 don't depend on each other.

## What I ran (on main plus all three merged, and on each branch alone)

| Check | Result |
|---|---|
| `@auction/branding` vitest (`--maxWorkers=2`) | 14 files, 357 tests pass |
| `@auction/ui` vitest | 92 files, 835 tests pass (#1645); 91 files, 837 tests pass (#1644) |
| `@auction/staff-ui` vitest | 97 files, 829 tests pass |
| `@auction/marketing-ui` cover vitest | 69 tests pass |
| Account `src/components` vitest | 38 files, 264 tests pass |
| Bid web: admin, layout, lot-card, lot-timer, marketing, artwork and sales component tests | all pass (28 files, 310 tests; then 120 files, 703 tests, 10 skipped) |
| Bid web `lax-system-tokens.test.ts`, staff-ui `tokens` and `motion-staff` | pass |
| `tsc` (turbo typecheck): ui, staff-ui, marketing-ui, web, account, shop-admin | pass |
| `turbo build`: web, account, shop, art, shop-admin and all 37 dependencies, all three merged | 42 of 42 tasks succeed |
| `biome check` on changed files; `lint:compositor`, `lint:ui-guardrails`, `lint:deps`, `lint:web-guardrails`, `lint:bid-public-kit`, `ci:shop-architecture` | all pass |

Screenshots (`review-shots/`): a harness renders the old and new markup of each changed loader, live dot and bar with each app's real compiled CSS (Bid, Account, Shop, lax.art, and shop-admin for the staff kit). It runs at 375px and DPR 2, in light and dark, with reduced motion off and on. It also samples the computed animation and transition of every element about 900ms in.

Two limits on that evidence. These are harness renders, not live routes: the apps need back ends that aren't available here. And `animate-ping` is no longer in the merged CSS, so the "before" mega-nav dot draws without its ring.
