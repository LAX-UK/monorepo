Verdict: SHIP

# Review: #1645, ui: one live-dot pulse and the kit skeleton for every loader (TCM-23)

Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §3.4, PR 4 ("`Skeleton` and `LiveDot` adoption (TCM-23)"). Audit row: `type-colour-motion.md` TCM-23. Design: `docs/design/motion.md` (MO12, MO13).

## Matches the plan row

Every evidence site in TCM-23 is changed, and nothing outside it:

- **Skeletons.** All of these move from `animate-pulse` / `motion-safe:animate-pulse` to `.lax-skeleton`, with size, radius and colour kept:
  - Account: `collection-card`, `home-needs-you-card`, `product-cards`
  - Bid: `lot-queue-sidebar` (3), `palette-skeleton`, `quick-look-dialog-sections` (2), `lot-card-bidder-state`, `bid-header-account`
- **Live dot.** Bid's header `animate-ping` ring is gone. The cover slide's Tailwind pulse and `StatusBadge`'s pulse become `.lax-live-dot-pulse`, a new kit class in `packages/ui/src/lax/live-dot.css`. The Bid lot dots' `live-dot-pulse` moves to `LiveDot pulse`.
- **Keyframes.** The new keyframes match Bid's `pulse-dot` exactly (opacity 1 → 0.3, `--lax-motion-pulse` on `--lax-ease-out`). The harness confirms this: Bid's countdown dot has the same opacity at the same instant before and after.

Using the `.lax-skeleton` class rather than the `Skeleton` component is in line with MO12, which already has Shop using the class directly. It keeps each loader's own shape.

## Visible change

Only what the row asks for. At rest, in light and dark at 375px, the loaders look the same (see `web-*`, `account-*`, `shop-*` and `art-*`). The motion changes are:

- Skeletons are hidden for 150ms, then fade in and pulse every 1.6s to 0.55 (was 2s to 0.5).
- The `StatusBadge` and cover dots breathe every 1.6s to 0.3 (was 2s to 0.5).
- The mega-nav badge no longer has an expanding ring.

All of this applies in Bid, Account, Shop and lax.art, and to `StatusBadge` live dots in both admins.

## Reduced motion

- The new dot class stops under OS `reduce` unless `force-allow`, and under `force-reduce`. Measured: no animation under `reduce` in Shop and lax.art. In Bid, its global rule also applies.
- Skeletons follow the existing `.lax-skeleton` rules. Account and staff pages are instant via `data-lax-product="account"` and the staff density. Public products keep the fade-in, and the pulse stops.
- One improvement: `StatusBadge` used `motion-safe:`, which ignored Bid's `force-allow`. It now follows the in-app switch.

## Performance

Opacity-only keyframes, so the work runs on the compositor. The PR also removes a `scale` ping animation and adds no JavaScript. `lint:compositor` passes.

## Clean code and tests

- `LiveDot` gains one optional `pulse` prop, and the callers stop hard-coding the class string.
- The CSS sits in the kit theme next to `skeleton.css`.
- New tests: `live-dot.test.tsx` (the prop) and `lax/live-dot.test.ts` (the theme import, opacity-only keyframes, the token, and both reduce paths). Updated: `status-badge`, `status-map` and Account `product-cards`.
- ui, marketing-ui, Account and Bid tests pass, and so do tsc, build, biome and the guardrail lints.

## Follow-ups (not in this row, none block)

1. **The kit relies on a Bid-only class.** `packages/ui/src/components/ui/countdown.tsx:103` still adds `live-dot-pulse`, and `apps/web/src/lib/presenters/status/core.ts:32` exports it as `liveUrgencyPulseClass`. That class exists only in Bid (`apps/web/src/styles/tokens-dark.css:194`), so the kit `Countdown` pulses its urgent text in Bid and nowhere else. Moving it to `.lax-live-dot-pulse` and deleting `pulse-dot` fits §3.4 PR 7 (TCM-25).
2. **Other `animate-pulse` uses remain.** They aren't skeletons or live dots, so they're outside this row:
   - `activate-set-password-form.tsx:23`
   - the stream `Video` icons (`onsite-stream-section.tsx:32`, `saleroom-overview-stream.tsx:21`)
   - the saleroom display texts (`saleroom-display-board.tsx:229`, `saleroom-display-pairing.tsx:33`)
   - the staff `connection-status-chip.tsx:14`
   - `live-bid-feed.tsx:117`

   Worth an audit line if MO2 ("only loaders and the live dot loop") is to hold.
3. **The mega-nav dot doesn't use the component.** It keeps its own markup with the pulse class on the wrapper. `LiveDot size="sm" pulse` would make it literally "one LiveDot".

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
