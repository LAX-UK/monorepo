# LAX kit adoption plan, second wave (all platforms)

Scanned on `main` at `5ea3d021` (2026-12-17) with `node scripts/check-kit-adoption.mjs`:
**416 findings left** in 207 files across six products. The first wave
([lax-bid-kit-adoption-plan.md](./lax-bid-kit-adoption-plan.md)) moved lax bid and Bid admin onto
the kit, built the K1–K4 kit pieces and the ratchet; this plan finishes the job for **every** app:

| Product | App folder | Surface |
|---|---|---|
| lax bid (public) | `apps/web` | everything outside the Bid admin folders |
| Bid admin | `apps/web` | `app/admin`, `app/display`, `components/admin`, `lib/admin`, `features/saleroom` (the ratchet's `isAdminPath`) |
| lax art | `apps/art` | all of `src` |
| LAX Admin | `apps/shop-admin` | all of `src` |
| lax account | `apps/account` | all of `src` |
| lax shop | `apps/shop` | all of `src` |

It keeps the first plan's rules:

- pull requests of **at most 35 files**, and **no file in two PRs** (checked by script for this plan:
  225 files, each in exactly one PR);
- PRs **ordered by user impact**: buyers and live sales first, then sign-in and payments, then
  account pages, then staff tools;
- the **Home budget rule**, tightened for this wave: lax bid Home's start-up JavaScript may move by
  **±1 byte at most** in any PR (see §5);
- no behaviour or copy change beyond the kit swap, unless a PR lists it and it is signed off.

In flight while this plan is written (not touched by any PR below):

| PR | What | Effect on this plan |
|---|---|---|
| #2162 | Calm fade for notices and form errors, CSS only (`packages/ui/src/lax/motion.css`) | Every `role="alert"` → `Notice` swap below gains the fade once it lands; no shared files. #2151 (the earlier kit version, listed in the kit reference) is also open. |
| #2163 | FAQ answers open on find-in-page with native `<details>` (`packages/ui/src/lax/disclosure.tsx`, marketing accordions, lax art artwork details) | Changes the `Disclosure` this plan moves `accordion` and `collapsible` onto. Every `accordion`/`collapsible` move below **waits for #2163** to merge. |

## 1. What is left, and why

The first wave's PRs merged with a "left out, and why" list. Those reasons are the shape of this
wave, because most of what remains could not move without a kit piece or without changing pixels:

- **Pixel-identical rule.** Wave 1 kept every screen identical to `main`. No lax token matches
  `neutral-950`, `white/50` or the older `brand-*` values exactly, so the saleroom projector, text over
  pictures and the lot timer pill kept their literal colours.
- **Home start-up JS.** A1 (lax bid Home) took several attempts (merged as #2164): most moved Home's
  start-up scripts. Even changes outside Home did (a `Drawer` swap regrouped Home's lazy palette chunks by 103 B; a
  shared formatter grew Home by 166 B), so those parts were reverted.
- **Missing kit pieces.** No colours for text over pictures, no inline busy mark, no lax
  `AccessDeniedState`, no `Count` cap ("99+"), no drop zone, no inverse banner, no `MetricCell`
  adapter for the older KPI tile contract, no decimal-string helper.
- **Detector false positives.** A `Field` wrapping a `TextInput` counts as two fields; hidden inputs
  count as fields; `Loading…` used as a skeleton's accessible label counts as a spinner.

Since then `formatExactCount` (#2150) and the bottom `Drawer` side have landed, so exact counts and
bottom sheets now have a kit answer.

## 2. Counts

From the scan on `5ea3d021`. Bid admin and lax bid public are split with the ratchet's own
`isAdminPath`. An older badge import counts twice by design (once as an older import, once as an
older badge import).

| Finding | lax bid public | Bid admin | lax art | LAX Admin | lax account | lax shop | **All** |
|---|--:|--:|--:|--:|--:|--:|--:|
| `buttonVariants()` | 5 | 0 | 18 | 0 | 0 | 0 | **23** |
| hand-written button classes | 2 | 1 | 0 | 0 | 0 | 0 | **3** |
| hand-rolled pill | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| older badge import | 2 | 1 | 0 | 0 | 0 | 0 | **3** |
| `text-[NNpx]` | 7 | 1 | 0 | 0 | 0 | 0 | **8** |
| `rounded-[Npx]` | 8 | 1 | 0 | 0 | 0 | 0 | **9** |
| Tailwind palette colour | 6 | 28 | 0 | 0 | 0 | 0 | **34** |
| older `brand-NNN` scale | 16 | 0 | 0 | 0 | 0 | 0 | **16** |
| `white`/`black` utility | 38 | 64 | 0 | 0 | 1 | 0 | **103** |
| raw hex/rgb/hsl | 10 | 9 | 3 | 3 | 6 | 0 | **31** |
| local money/number formatting | 37 | 16 | 1 | 13 | 2 | 2 | **71** |
| spinner / `Loading…` | 17 | 4 | 0 | 0 | 0 | 0 | **21** |
| `loading.tsx` without `PageSkeleton` | 5 | 9 | 0 | 3 | 0 | 0 | **17** |
| older `@auction/ui/components` import | 20 | 5 | 14 | 0 | 2 | 2 | **43** |
| `role=alert/status` without `Notice` | 4 | 1 | 1 | 2 | 0 | 0 | **8** |
| 2+ field form without error summary | 3 | 9 | 1 | 7 | 1 | 1 | **22** |
| **Findings** | **184** | **149** | **38** | **28** | **12** | **5** | **416** |
| **Files** | **93** | **49** | **28** | **25** | **7** | **5** | **207** |

The baseline file still lists 418: `components/layout/palette/palette-item-badge.tsx` already went
to zero (2 counts) and the check prints a hint to lower it. G1 lowers it.

Older parts the kit reference lists as "still to move" (§6 of
[lax-kit-reference.md](./lax-kit-reference.md)). The ratchet does not count them yet (they are not in
`OLDER_MODULES`); this plan moves them and then G2 adds them to the ratchet.

| Older part | Files | Kit piece | PR |
|---|--:|---|---|
| `wizard-progress` | 6 (lax bid) | `Stepper` / `StepperProgress` | BP5 (4), BP8 (2) |
| `wizard-nav` | 1 | `StepperNav` | BP8 |
| `wizard-context-strip` | 1 | `StepperContext` | BP8 |
| `timeline-stages` | 1 | `Stepper` without `onStepClick` (read-only) | BP7 |
| `accordion` (path import and the root `Accordion` export) | 4 lax bid, 3 lax art, 1 lax shop | `Disclosure` / `DisclosureGroup` (after #2163) | BP4, BP8, AR1, AR2, SH2 |
| `collapsible` | 3 | `Disclosure` (after #2163) | BP4, BP7 |
| `marketing-pagination` | 1 | `Pagination` (`formatPage` for "01") | BP4 |

Out of scope: the K1/K2 gap modules that already have a kit piece but are not counted (`record-row`
28 files, `surface` 21, `typography` 19, `inline-action-menu` 8, `popover` 7 and smaller ones, about
110 files, nearly all lax bid account pages). They need their own plan once this wave lands
(question 7).

## 3. What each finding means, and the kit fix

| Finding | What it means | Kit fix |
|---|---|---|
| `buttonVariants` | `buttonVariants()` called in an app to style a link or button by hand | `ButtonLink` (safe in server components), `Button`, `TextLink` |
| `handButton` | a `<a>`/`<Link>`/`<button>` with its own `inline-flex rounded px bg h` classes | `Button`, `ButtonLink`, `TextLink` |
| `handPill` | a `rounded-full` span with small padding, small text and a fill | `StatusBadge`, `MappedStatusBadge`, `Count` |
| `olderBadgeImport` | `badge`, `status-badge`, `dot-status-pill`, `live-badge`, `lot-auction-type-pill` from `@auction/ui/components` | `StatusBadge` (`dot` shape, `live` tone) via `defineStatusMap` |
| `pxText` | `text-[NNpx]` | the `text-lax-*` step (11→`2xs`, 12, 13 … 40); 9 and 10 px snap to `text-lax-2xs` |
| `pxRadius` | `rounded-[Npx]` | `rounded-lax-badge` (4), `control` (6), `menu` (8), `card` (12), `pill` |
| `paletteColour` | Tailwind palette (`neutral-950`, `emerald-500`) | a lax token; the projector uses the display tokens (K6) |
| `brandScale` | the older `brand-NNN` scale, fixed hex with no dark pair | `text-lax-fg`, `bg-lax-ink`, `border-lax-line` … |
| `whiteBlack` | `bg-white`, `text-black/70` | `bg-lax-surface`, `text-lax-fg`; over a picture the on-media tokens (K6) |
| `rawColour` | `#hex`, `rgb()`, `hsl()` in code | a token; values a third party needs as literals come from one module (K8) |
| `localFormat` | `Intl.NumberFormat`, `toLocaleString`, `toFixed(0)`, `toFixed(2)`, `` `£${` `` | `formatMoney`, `formatMajorMoney`, `formatExactCount`, `formatStaffMoney`/`formatStaffNumber`; machine strings use `toDecimalAmount` (K7) |
| `spinner` | `animate-spin`, `Loader2`, `Loading…` text | `PageSkeleton`/`Skeleton`, `Button loading`; a status icon uses `BusyMark` (K8) |
| `loadingRoute` | a `loading.tsx` that never reaches `PageSkeleton` (or a staff skeleton in admin) | wrap the existing shape in `PageSkeleton` children, or `ListPageSkeleton` / `DetailPageSkeleton` / `FormPageSkeleton` |
| `olderImport` | an older `@auction/ui/components/*` module with a kit replacement | the replacement in the kit reference §5 table |
| `roleAlert` | `role="alert"`/`"status"` in a file that uses no `Notice` | `Notice`, `NoticeLive`, `notify` |
| `formNoSummary` | a `<form>` with 2+ fields and no error summary | `ErrorSummary` + `useFormErrors` (`useRhfFormErrors` for react-hook-form); staff: `FormErrorSummary` |

Every PR author confirms each finding before changing it. A false positive is fixed in the detector
(G1), never "fixed" in the app and never by raising the baseline.

## 4. Kit gaps to add first

Packages and scripts only; no app file. They run in Wave 0, in parallel with each other. None of
them touches a file in #2162 or #2163.

| Id | Kit piece | Why (findings it unblocks) | Files (new unless stated) |
|---|---|---|---|
| K5 | **Tab panel fade** (decision below) | the approved "tab content fades 150ms" spec | `packages/ui/src/lax/tab-panels.tsx`, `packages/ui/src/components/ui/tabs.tsx`, `packages/marketing-ui/src/marketing-underline-tabs-panel.tsx`, `packages/ui/src/components/ui/review-split-pane.tsx` (all existing) + tests |
| K6 | **On-media and display tokens**: `--color-lax-on-media`, `-on-media-muted`, `-media-scrim`, `-media-chip`, a `lax-media-scrim-b`/`-t` gradient utility; a `display` scheme scope whose values equal today's projector colours | most of the 103 `whiteBlack`, the 16 `brandScale` and the 28 Bid admin `paletteColour` (text over pictures, lot timer pill, saleroom display) | `packages/ui/src/lax/theme.css`, `media-tokens.test.ts`, `display-scheme.css` + test |
| K7 | **Numbers**: `toDecimalAmount(pence)` ("1234.50", no grouping, for form values, JSON-LD, CSV, API bodies), `formatDecimal(value, digits)` for ratios and zoom, `formatPercent` | the `localFormat` findings that build machine strings or ratios, not display text; 1 `handPill` | `packages/ui/src/lib/money-parse.ts`, `packages/ui/src/lib/number.ts` + tests |
| K7b | **Count max**: `Count` `max` ("99+") | the tab bar badge in BP7 (`Count max={99}`); split out of K7 because in a size build it grew lax bid Home's start-up JavaScript by 2 bytes, over the ±1 B limit, so it needs a PR that pays for those bytes | `packages/ui/src/lax/count-badge.tsx` + tests |
| K8 | **Feedback**: `BusyMark` (the `Button`'s busy glyph, decorative, still under reduced motion), `BusyButton` that keeps `onClick` (Popover triggers; a separate module from `Button`, so Home stays byte-equal), `NoticeLive reserveSpace`, `NoticeBanner` (full-width solid bar; a separate module from `Notice`, so Home stays byte-equal), lax `AccessDeniedState` (re-export of the older one with today's props and copy), `readLaxColour(token, fallback)` for canvas, print windows and Stripe | status-icon `spinner` findings, empty live regions, 6 older `access-denied-state`, the Stripe, print-window and QR `rawColour` findings | `packages/ui/src/lax/busy-mark.tsx`, `button.tsx`, `notice-live.tsx`, `notice.tsx`, `access-denied-state.tsx`, `read-colour.ts`; `packages/branding/src/stripe-appearance.ts` (own subpath, not loaded by Home) |
| K9 | **Data**: `FileDropzone` (drag and drop over `FilePickerButton`), `metricCellFromKpiTile` adapter, dot-pill tones (`live`, `sold`, `public` …) as a `defineStatusMap` preset | 2 `file-upload-trigger`, 7 `kpi-tile`/`stat-strip`, 3 `dot-status-pill` | `packages/ui/src/lax/file-dropzone.tsx`, `packages/staff-ui/src/data/metric-cell-from-kpi.ts`, `packages/ui/src/lax/status-presets.ts` + tests |
| G1 | **Detector refinements and exemptions** (scripts only) | 14 false-positive or data findings | see G1 below |

Each K PR that changes a module in Home's graph (`count-badge.tsx`, `button.tsx`, `notice-live.tsx`,
`theme.css` is CSS and does not count) attaches the Home size report and holds the ±1 B rule.

### Decision: tab panel fade — yes (K5)

Add `data-lax-motion="tabpanel"` to the kit `Tabs` panel, `TabsContent`, the marketing underline
panel and `ReviewSplitPane`. The CSS rule already exists in `motion.css` (no edit there, so no
overlap with #2162 or #2163), Radix's first-mount guard keeps page load still, staff run at 150ms,
and the underline stays instant. Today it reaches lax art's artwork details and Bid admin's
sale-cover slots (which then drop their own fade); route tabs (`TabNav`, `OverflowTabs`) change with
the page and stay out of scope (MC10 in [motion-coverage.md](./motion-coverage.md)). Proof: a
tab-switch recording and a first-paint recording with no animation.

### Decision: kit image component — no

- **No finding needs it.** None of the 416 findings is an image; the colour findings around images are
  about text and scrims *over* pictures, which K6's tokens fix.
- **The products load pictures differently.** `next/image` is used in 6 lax bid files only; lax art
  and lax shop use their own media components and loaders. One wrapper would either hide those
  differences or grow props for each.
- **Home budget.** A shared image wrapper would enter Home's client bundle; under ±1 B that is not
  affordable for no finding.
- **The shared behaviour already exists** as CSS and small pieces: `.lax-image-fade` (lazy images
  only, protects LCP), `MediaPlaceholder`, `RecordRowMedia`, the card hover classes.

Revisit when a third product needs the same frame + placeholder + fade combination.

## 5. The Home route and its ±1 B budget

Traced from `app/layout.tsx`, `app/(marketing)/layout.tsx`, `app/(marketing)/(home)/page.tsx` and
`loading.tsx`, the `error`, `global-error` and `not-found` files, following `@/` and relative
imports (type-only skipped). 778 modules reachable; 428 in the start-up client bundle, 181 more only
in lazy chunks.

**32 files with findings are on Home** and are in BP1 and BP2 only:

| Where | Files | PR |
|---|--:|---|
| Home route, server only | 9 | BP1 |
| Home start-up client bundle | 11 | BP2 |
| Home lazy chunks only (account menu, switcher, quick look, status chip) | 12 | BP2 |

The rule for this wave: the route size report (`pnpm route-js` with the CI size-build settings,
`scripts/route-js-size-report.mjs` base vs head) shows lax bid Home's start-up scripts **within
±1 byte** of `main`. The CI check's 1 KB tolerance stays as it is; this is stricter on purpose.

What that means in practice:

- A class swap in a client file changes the string's length in the bundle. BP2 pays for each one
  with an equal saving in Home's own client files (the duplicated `Intl` code in `lib/ui/format.ts`,
  `lib/money/currency.ts` and `lib/hang/hang-money.ts` becoming re-exports of `@auction/ui/lib/money`
  is the main source) and shows the arithmetic in the PR.
- Lazy chunks are not start-up scripts, but regrouping them renames chunks in the runtime map (wave 1
  hit this twice). Import kit pieces by their own subpath, never the barrel; keep
  `lot-quick-look-dialog.lazy.tsx` lazy; never add `"use client"`.
- **Every** PR in this plan attaches the Home size report, not only BP1 and BP2: wave 1 showed that
  changes far from Home can move it.
- If a PR cannot hold ±1 B, it drops the file that moves Home and the file waits for a later PR, rather
  than spending budget.

## 6. PR plan

### Summary, per app

| App | PR | Title | Files | Findings | Risk | Wave |
|---|---|---|--:|--:|---|---|
| lax bid | BP1 | Home server sections on the kit (Home ±1 B) | 9 | 15 | High (Home) | 1, alone |
| lax bid | BP2 | Home header, lot card, quick look and formatters on the kit (Home ±1 B) | 23 | 57 | High (Home) | 1, alone after BP1 |
| lax bid | BP3 | Live bidding: bid dialog, connection notice, lot timer, live stream | 8 | 29 | High (live sale) | 1 |
| lax bid | BP4 | Sale, lot and gallery pictures on on-media tokens; sales filters, pagination, sell sections | 19 | 25 | Medium | 2 |
| lax bid | BP5 | Sign-in, set-password and onboarding on Stepper (security review) | 8 | 4 | Medium–high (security) | 1 |
| lax bid | BP6 | Payouts and Stripe Connect (security review) | 5 | 12 | Medium–high (security) | 1 |
| lax bid | BP7 | Account switcher, organisations, workspace and buyer agents | 21 | 28 | Medium | 2 |
| lax bid | BP8 | Selling: submission wizard on Stepper, consignments, uploads and exports | 16 | 13 | Medium | 2 |
| Bid admin | BA1 | Saleroom display and clerk on display tokens | 12 | 94 | High (live sale) | 1 |
| Bid admin | BA2 | Impersonation banner, payout settlement, buyer-agent limit, paddle change (security review) | 4 | 5 | Medium–high (security) | 1 |
| Bid admin | BA3 | Loading routes, dialogs and forms, QR codes and sale cover | 22 | 30 | Medium | 2 |
| Bid admin | BA4 | View models: kit formatters, MetricCell and status presets | 9 | 13 | Low–medium | 2 |
| lax art | AR1 | Home, catalogue, editorial and help pages: ButtonLink | 16 | 18 | Medium | 2 |
| lax art | AR2 | Search, filters and enquiry forms on the kit | 7 | 12 | Medium | 2 |
| lax art | AR3 | Artist application, account and structured data | 4 | 5 | Low–medium | 2 |
| LAX Admin | LA1 | Orders, fulfilment and enquiries | 7 | 7 | Medium | 2 |
| LAX Admin | LA2 | Sign-in and loading routes (security review) | 4 | 4 | Medium (security) | 1 |
| LAX Admin | LA3 | Catalogue dialogs, prices and release alerts | 13 | 14 | Low–medium | 2 |
| lax account | AC1 | Payout card, data export, selling and shell (security review) | 7 | 12 | Medium–high (security) | 1 |
| lax shop | SH1 | Checkout form error summary (security review) | 1 | 1 | High (payment) | 1 |
| lax shop | SH2 | Artwork viewer, basket panel, order problem, structured data, filters | 5 | 4 | Medium | 2 |
| scripts | G1 | Detector refinements, data exemptions, baseline lowered | 5 app files owned (not edited) | 14 | Low | 0 |
| scripts | G2 | Ratchet the older parts, strict lower | scripts only | — | Low | 4 |
| | | **Total** | **225** | **416** | | |

PR count per app: lax bid 8, Bid admin 4, lax art 3, LAX Admin 3, lax account 1, lax shop 2; kit 5
(K5–K9); scripts 2 (G1, G2). **28 PRs.**

### Waves

1. **Wave 0 — kit and scripts:** K5–K9 and G1, in parallel. K5 lands after #2162 (both describe tab
   and notice motion in the motion doc; the code does not overlap). Nothing that moves `accordion` or
   `collapsible` starts before #2163 merges.
2. **Wave 1 — highest impact, each in its own window:**
   - BP1, then BP2, each alone in a Home merge window (Home measurement must not mix with other PRs).
   - Live sale: BP3 and BA1, merged on a day with no live or timed sale closing, with a run on test
     against a rehearsal sale first.
   - Security review: SH1, BP5, BP6, AC1, LA2, BA2 — as soon as a reviewer is free.
3. **Wave 2 — everything else, in parallel** (no shared files): BP4, BP7, BP8, BA3, BA4, AR1, AR2,
   AR3, LA1, LA3, SH2. Order inside the wave when reviewers are short: BP4, AR1, SH2, AR2, BP7, BP8,
   LA1, BA3, AR3, LA3, BA4.
4. **Wave 3 — follow-ups** from each PR's "left out, and why" list, one small PR per item, still one
   file per PR.
5. **Wave 4 — G2:** ratchet the older parts and switch CI to `--strict-lower`; update
   [lax-kit-reference.md](./lax-kit-reference.md) §6 and [motion-coverage.md](./motion-coverage.md).

Every PR: no behaviour or copy change beyond the kit swap unless listed; existing tests green;
`pnpm lint:ui-guardrails`, `pnpm lint:kit-adoption`, `pnpm lint:bid-public-kit` and the app's lint;
the Home size report (§5); before/after screenshots at 1440 and 375, light and dark (real pages per
[real-page-shots.md](./real-page-shots.md)). Migration PRs do not edit the baseline (a lower count is
a hint, not a failure); G1 and G2 lower it.


## 7. lax bid (public) — `apps/web/src`

### BP1. Home server sections on the kit (Home ±1 B)

**9 files · 15 findings** · all under `apps/web/src/` · all server-only on Home

| File | Findings |
|---|---|
| `app/(marketing)/(home)/loading.tsx` | loading.tsx without PageSkeleton; Home route (server) |
| `components/layout/auctions-menu-aside.tsx` | rounded-[Npx] `rounded-[var(--lax-radius-badge,9999px)]`; Home route (server) |
| `components/layout/footer-socials.tsx` | brand scale `text-brand-800`; Home route (server) |
| `components/layout/lax-logo.tsx` | text-[NNpx] `text-[11px]` `text-[10px]` `md:text-[11px]` ×5; brand scale `text-brand-900`; Home route (server) |
| `components/marketing/marketing-section.tsx` | text-[NNpx] `md:text-[32px]`; Home route (server) |
| `components/sections/home/sections/home-also-live-row.tsx` | buttonVariants(); Home route (server) |
| `components/sections/home/sections/home-selling-band.tsx` | buttonVariants() ×2; Home route (server) |
| `components/sections/home/skeletons/home-skeleton.tsx` | older `skeleton`; Home route (server) |
| `components/sections/results/results-sale-row.tsx` | buttonVariants(); Home route (server) |

Kit to adopt: `ButtonLink` for the four `buttonVariants()` links; `text-lax-2xs` / `text-lax-32` for
the logo and section sizes (9 and 10 px snap to 11, see question 1); `text-lax-fg` for the brand
scale; `rounded-lax-badge` (the arbitrary value already reads the badge token); `PageSkeleton` with
the Home shape as children for `loading.tsx` and `home-skeleton.tsx`.

Risk: **High (Home).** Server files ship no JS of their own, but `ButtonLink` is a client module: each
use adds a client reference to Home's manifest. Try it first; if the report moves by more than 1 B,
keep `buttonVariants` in those three sections and record it (question 2) rather than adding a
server-only button to the kit.

Screenshots: Home signed out and signed in, Home loading (throttled), footer, results row; 1440 and
375, light and dark. Home size report base vs head.

Parallel: alone in its Home merge window.

### BP2. Home header, lot card, quick look and formatters on the kit (Home ±1 B)

**23 files · 57 findings** · all under `apps/web/src/` · 11 in Home's start-up bundle, 12 in its lazy chunks

| File | Findings |
|---|---|
| `components/analytics/analytics-debug-panel.tsx` | text-[NNpx] `text-[10px]`; palette `text-green-700` `dark:text-green-400` `text-red-700` ×6; **Home lazy chunk** |
| `components/gallery/engine/lightbox-styles.ts` | raw colour `rgb(0 0 0)`; **Home lazy chunk** |
| `components/layout/account-menu-items.tsx` | brand scale `text-brand-900` `hover:text-brand-800` ×3; **Home lazy chunk** |
| `components/layout/account-menu/as-dropdown-item.tsx` | older `dropdown-menu`; **Home lazy chunk** |
| `components/layout/account-switcher/account-switcher-list.tsx` | hand-rolled pill; spinner / 'Loading…' `Loader2` `animate-spin` ×3; role=alert/status without Notice; **Home lazy chunk** |
| `components/layout/account-switcher/account-tile.tsx` | rounded-[Npx] `rounded-[6px]` `rounded-[4px]` ×2; **Home lazy chunk** |
| `components/layout/announcer.tsx` | role=alert/status without Notice; **Home client bundle** |
| `components/layout/bid-header-account.tsx` | white/black; role=alert/status without Notice; **Home client bundle** |
| `components/lot-card/lot-card-action.tsx` | buttonVariants(); **Home client bundle** |
| `components/lot-card/lot-card.tsx` | brand scale `text-brand-900` `text-brand-500` ×2; **Home client bundle** |
| `components/marketing/auth-required-toast.tsx` | hand-written button classes; **Home client bundle** |
| `components/marketing/kbd-hint.tsx` | brand scale `border-brand-300/80` `text-brand-900` ×2; **Home client bundle** |
| `components/marketing/lot-quick-look/lot-quick-look-dialog.lazy.tsx` | spinner / 'Loading…' `Loader2` `animate-spin` ×3; **Home client bundle** |
| `components/marketing/lot-quick-look/lot-quick-look-dialog.tsx` | older `bottom-sheet`; **Home lazy chunk** |
| `components/marketing/lot-quick-look/lot-quick-look-enrichment.ts` | local formatting `.toFixed(2)` ×2; **Home lazy chunk** |
| `components/marketing/lot-quick-look/quick-look-dialog-sections.tsx` | hand-rolled pill; **Home lazy chunk** |
| `components/marketing/nav-label.tsx` | brand scale `hover:text-brand-900`; **Home client bundle** |
| `components/ui/status-chip.tsx` | older `dot-status-pill`; **Home lazy chunk** |
| `lib/hang/hang-money.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×2; **Home client bundle** |
| `lib/money/currency.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×3; **Home client bundle** |
| `lib/presenters/status/resolver.ts` | older `dot-status-pill`; **Home lazy chunk** |
| `lib/ui/format.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×11; **Home client bundle** |
| `lib/ui/overlay-tone-classes.ts` | rounded-[Npx] `rounded-[4px]`; **Home client bundle** |

Kit to adopt: `formatMoney` / `formatMajorMoney` / `formatExactCount` (`@auction/ui/lib/money`,
`@auction/ui/lax/count`) behind the existing exports of `lib/ui/format.ts`, `lib/money/currency.ts`
and `lib/hang/hang-money.ts` (thin re-exports, identical output pinned by snapshot tests of every
caller format); `StatusBadge` with the K9 dot-pill preset for `status-chip.tsx` and the shared
`resolver.ts` (return shape kept; the "Scheduled" badge moves to a neutral ring, the wave 1 A3
follow-up); `Menu` for `as-dropdown-item.tsx`; `Drawer side="bottom"` for the quick look on phones;
`BusyMark` (K8) for the switcher and quick-look fallbacks; `NoticeLive` for the switcher errors;
`ButtonLink` / `Button` for the lot card action and the sign-in toast; `rounded-lax-badge` /
`rounded-lax-control`; lax colour tokens for the brand scale. `announcer.tsx` is an `sr-only` page
announcer: confirm it is not a message box; if not, G1's detector rule clears it and this PR leaves it.

Risk: **High (Home).** The ±1 B rule applies to the start-up scripts (§5). `lib/ui/format.ts` and
`lib/money/currency.ts` are imported far beyond Home; `resolver.ts` feeds every status chip.

Screenshots: Home signed out and in, header account menu open, account switcher open (list, busy,
error), lot quick look from a Home lot card (desktop dialog and phone bottom sheet), ⌘K palette with
results; 1440 and 375, light and dark. Home size report with the byte arithmetic.

Parallel: alone in its Home merge window, after BP1.

### BP3. Live bidding: bid dialog, connection notice, lot timer, live stream

**8 files · 29 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `components/lot-page/bid/bid-dialog.lazy.tsx` | role=alert/status without Notice |
| `components/lot-page/lot-connection-notice.tsx` | spinner / 'Loading…' `Loader2` `animate-spin` ×3 |
| `components/lot-timer/lot-timer-pill.tsx` | rounded-[Npx] `rounded-[5.33px]` ×2; brand scale `text-brand-100` `text-brand-100/85` ×3; raw colour `rgba(18,18,18,0.4)` ×2 |
| `components/lot-timer/pill-surface.ts` | brand scale `bg-brand-900/85` `bg-brand-900/70` ×2; white/black ×6 |
| `components/marketing/deferred-live-iframe.tsx` | white/black ×7 |
| `components/marketing/sale-stream-preview.tsx` | white/black |
| `components/sections/artwork/online/user-bids-history.tsx` | rounded-[Npx] `rounded-[24px]` |
| `lib/saleroom/open-lots-label.ts` | local formatting `.toLocaleString(` |

Kit to adopt: `NoticeLive reserveSpace` (K8) for the bid dialog's empty status line (keeps the
dialog height); `BusyMark` for the reconnecting icon; on-media tokens (K6) for the timer pill, the
live-stream poster and the stream preview; `rounded-lax-badge` for the pill (5.33 px today) and
`rounded-lax-card` for the bid history card (24 px today) — both visible, see question 1;
`formatExactCount` for the open-lots label.

Risk: **High (live sale).** Bidding, the countdown and the connection state are on screen while a
sale runs. No change to timers, announcements or the bid flow; merge on a day with no sale closing.

Screenshots: lot page during a live sale (timer pill in each state, reconnecting notice, bid dialog
loading and open, bid history), sale page live stream before and after play; 1440 and 375, light and
dark.

Parallel: yes (wave 1, live-sale window).

### BP4. Sale, lot and gallery pictures on on-media tokens; sales filters, pagination, sell sections

**19 files · 25 findings** · all under `apps/web/src/` · 5 files move older parts only

| File | Findings |
|---|---|
| `app/(marketing)/lot/[slug]/[id]/loading.tsx` | loading.tsx without PageSkeleton |
| `components/gallery/parts/filmstrip.tsx` | white/black |
| `components/gallery/parts/gallery-hero.tsx` | white/black |
| `components/gallery/parts/thumb-pile-3-plus-n.tsx` | white/black ×5 |
| `components/gallery/parts/view-all-sheet.tsx` | older `bottom-sheet` |
| `components/lot-page/lot-media/swipe-view.tsx` | white/black ×2 |
| `components/marketing/sale-card-editorial.tsx` | white/black ×4 |
| `components/sections/artwork/redesign/lot-more-from-rail.tsx` | brand scale `bg-brand-900` |
| `components/sections/saleroom/day-gallery/day-gallery-overflow-tile.tsx` | white/black ×3 |
| `components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.tsx` | older `bottom-sheet` |
| `components/sections/saleroom/day-gallery/day-media-thumbnail.tsx` | white/black ×2 |
| `components/sections/sales/card/sale-card-media.tsx` | white/black |
| `components/sections/sales/featured-auction-card.tsx` | white/black |
| `components/sections/sales/sales-calendar-grid-card.tsx` | white/black |
| `components/sections/sales/sales-filter-sidebar.tsx` | older `accordion` → `Disclosure` (after #2163) |
| `components/sections/saleroom/saleroom-overview-terms.tsx` | older `collapsible` → `Disclosure` (after #2163) |
| `components/marketing/marketing-pagination.tsx` | older `marketing-pagination` → lax `Pagination` (`formatPage` for "01") |
| `components/marketing/sell-journey/sell-photos-section.tsx` | older `accordion` → `Disclosure` (after #2163) |
| `components/marketing/sell-journey/sell-prepare-section.tsx` | older `accordion` → `Disclosure` (after #2163) |

Kit to adopt: on-media tokens and the scrim utility (K6) for every caption, count and control over a
picture; `Drawer side="bottom"` for the two "View all" sheets; `PageSkeleton` children for the lot
page loading shape; `Disclosure` for the filter sidebar, terms and sell sections (after #2163);
lax `Pagination` inside `marketing-pagination.tsx` (its callers keep their props).

Risk: **Medium.** Text over pictures must keep its contrast on light and dark pictures: check the
darkest and the lightest lot image for each card.

Screenshots: sale card (editorial, calendar grid, featured), lot gallery (filmstrip, hero, swipe,
thumb pile), day gallery, sales filters, a paged list, sell page; 1440 and 375, light and dark.

Parallel: yes. Waits for K6 and #2163.

### BP5. Sign-in, set-password and onboarding on Stepper (security review)

**8 files · 4 findings** · all under `apps/web/src/` · 4 files move older parts only

| File | Findings |
|---|---|
| `app/(task)/onboarding/identity/page.tsx` | hand-rolled pill |
| `app/(task)/onboarding/organisation/org-onboarding-shell.tsx` | spinner / 'Loading…' `Loading…`; also older `wizard-progress` → `StepperProgress` |
| `app/(task)/onboarding/organisation/step/connect/loading.tsx` | loading.tsx without PageSkeleton |
| `components/auth/activate-set-password-form.tsx` | spinner / 'Loading…' `Loading…` |
| `components/auth/primitives/auth-step-shell.tsx` | older `wizard-progress` → `StepperProgress` |
| `components/kyc/identity-onboarding-shell.tsx` | older `wizard-progress` → `StepperProgress` |
| `lib/auth/sign-up-persona-options.ts` | older `wizard-progress` types → `Stepper` step shape |
| `lib/auth/hooks/use-activate-set-password-controller.ts` | no finding: `shouldFocusError: false` so the set-password form can show `ErrorSummary` (wave 1 follow-up) |

Kit to adopt: `StepperProgress` for every `wizard-progress` use; `StatusBadge` for the identity
step's pill; the set-password form shows `ErrorSummary` with inline errors (2 fields), with
`shouldFocusError: false` in its controller (the wave 1 follow-up); `PageSkeleton` children for the
connect step loading; the `Loading…` label on a skeleton stays (G1 clears it).

Risk: **Medium–high (security).** Sign-in, set-password and identity checks: a security reviewer
confirms no change to form posts, redirects, tokens or what is logged, and that focus and
announcements on errors still work.

Screenshots: sign-up persona step, set-password (empty, invalid, valid), organisation onboarding
steps, identity onboarding; 1440 and 375, light and dark.

Parallel: yes (security review).

### BP6. Payouts and Stripe Connect (security review)

**5 files · 12 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `app/(client)/organisation/payouts/loading.tsx` | loading.tsx without PageSkeleton |
| `app/(client)/selling/payout-setup/loading.tsx` | loading.tsx without PageSkeleton |
| `components/dashboard/kyc-verification-banner.tsx` | local formatting `.toFixed(2)` ×2 |
| `components/dashboard/overview/compliance-status-strip.tsx` | hand-written button classes |
| `lib/connect/use-connect-appearance.ts` | raw colour `#f2f1df` `#000000` `#1a1614` ×7 |

Kit to adopt: Stripe appearance fallbacks from `@auction/branding/stripe-appearance` (K8; its own
subpath, so Home never loads it — the wave 1 attempt through the shared branding module grew Home);
`PageSkeleton` children around `ConnectPageSkeleton`; `formatMoney` with `formatMajorMoney` for the
exposure figures; `ButtonLink` with the warning tone for the compliance strip (pinned by an existing
contrast test, so the test is updated in the same PR).

Risk: **Medium–high (security, payments).** Stripe Connect onboarding and payout setup. Reviewer
checks the embedded component still receives the same appearance values in light and dark.

Screenshots: payout setup, organisation payouts, KYC banner (each state), compliance strip; 1440 and
375, light and dark.

Parallel: yes (security review).

### BP7. Account switcher, organisations, workspace and buyer agents

**21 files · 28 findings** · all under `apps/web/src/` · 3 files move older parts only

| File | Findings |
|---|---|
| `components/layout/account-switcher/account-switcher.tsx` | spinner / 'Loading…' `Loader2` `animate-spin` ×3 |
| `components/layout/account-switcher/no-access.tsx` | older `access-denied-state` |
| `components/layout/account-switcher/switch-account-action.tsx` | spinner / 'Loading…' `Loader2` `animate-spin` ×3 |
| `components/layout/account-switcher/switch-confirmation.tsx` | 2+ field form without error summary |
| `components/organisation-team/workspace-tab-no-access.tsx` | older `access-denied-state` |
| `components/organisations/organisation-tab-no-access.tsx` | older `access-denied-state` |
| `components/organisations/workspace-page-no-access.tsx` | older `access-denied-state` |
| `components/workspace/workspace-tab-bar.tsx` | hand-rolled pill |
| `app/(client)/organisation/page.tsx` | older `timeline-stages` → `Stepper` (read-only, no `onStepClick`) |
| `components/organisation-home/home-role-guide.tsx` | older `collapsible` → `Disclosure` (after #2163) |
| `components/ui/collapsible-section.tsx` | older `collapsible` → `Disclosure` (after #2163) |
| `components/organisation-team/organisation-limit-dialog.tsx` | local formatting `.toLocaleString(` |
| `lib/organisation-home/organisation-dashboard-view.ts` | local formatting `.toLocaleString(` ×2 |
| `components/dashboard/auction-interests-settings-form.tsx` | white/black ×2; 2+ field form without error summary |
| `components/dashboard/primitives/kpi-row.tsx` | older `kpi-tile`, `stat-strip` ×2 |
| `lib/dashboard/kpi-slot-conventions.ts` | older `kpi-tile` |
| `lib/data/view-models/dashboard-portfolio.vm.ts` | local formatting `.toFixed(2)` |
| `lib/buying/account-buying-figures.ts` | local formatting `.toFixed(2)` |
| `components/charts/chart-renderer.tsx` | local formatting `.toLocaleString(` ×2 |
| `lib/buyer-agents/authorisation-draft.ts` | local formatting `.toLocaleString(` |
| `lib/buyer-agents/authorisation-presenter.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×2 |

Kit to adopt: lax `AccessDeniedState` (K8, same copy) for the four no-access screens; `BusyButton`
(keeps `onClick`, K8; separate module from `Button`) for the two switch triggers; `ErrorSummary` for the switch confirmation;
`Count max={99}` (K7b) for the tab bar badge; `Stepper` (read-only) for the organisation timeline;
`Disclosure` (after #2163); `metricCellFromKpiTile` (K9) for `kpi-row` and its slot conventions;
`formatExactCount` for limits and dashboard counts; `toDecimalAmount` (K7) for the decimal strings
in buying figures and the portfolio view model; on-media tokens for the interests picture check.

Risk: **Medium.** Switching account must keep closing the list during a switch.

Screenshots: account switcher (switching, confirmation, no access), organisation home and timeline,
workspace tabs with 99+ badge, interests settings, buyer agent authorisation; 1440 and 375, light and
dark.

Parallel: yes. Waits for K7, K7b, K8, K9 and #2163.

### BP8. Selling: submission wizard on Stepper, consignments, uploads and exports

**16 files · 13 findings** · all under `apps/web/src/` · 5 files move older parts only

| File | Findings |
|---|---|
| `components/dashboard/submission-wizard/submission-wizard.tsx` | older `wizard-progress` → `StepperProgress` |
| `components/dashboard/submission-wizard/wizard-stepper.tsx` | older `wizard-progress` → `Stepper` |
| `components/dashboard/submission-wizard/wizard-footer.tsx` | older `wizard-nav` → `StepperNav` |
| `components/dashboard/submission-wizard/submission-draft-context-strip.tsx` | older `wizard-context-strip` → `StepperContext` |
| `components/dashboard/submission-wizard/steps/review-step.tsx` | older `accordion` → `Disclosure` (after #2163) |
| `components/dashboard/seller/consignment-agreement-panel.tsx` | older `label` |
| `components/dashboard/seller/consignment-messages/consignment-message-item.tsx` | rounded-[Npx] `rounded-tl-[4px]` |
| `lib/seller/consignment-message-composer.ts` | local formatting `.toLocaleString(` |
| `components/forms/catalog-media/catalog-media-dropzone.tsx` | older `file-upload-trigger` |
| `components/forms/document-upload-field.tsx` | older `file-upload-trigger` |
| `components/forms/category-picker.tsx` | older `bottom-sheet` |
| `lib/forms/schemas/admin-lot-defaults.ts` | local formatting `.toFixed(2)` |
| `lib/forms/error-copy.ts` | local formatting `.toLocaleString(` |
| `components/exports/export-confirm-sheet.tsx` | local formatting `.toLocaleString(`; older `sheet` |
| `components/exports/export-job-row.tsx` | local formatting `.toLocaleString(` ×2 |
| `components/exports/export-manager-sheet.tsx` | older `sheet` |

Kit to adopt: `Stepper`, `StepperProgress`, `StepperNav`, `StepperContext` for the submission
wizard; `Disclosure` for the review step (after #2163); `FileDropzone` (K9) for the two drop areas;
`Drawer side="bottom"` for the category picker on phones; `DrawerPanel` for the export sheets (with
the Home report — wave 1 saw this regroup Home's lazy chunks); `Field` for the agreement panel;
`rounded-lax-badge` for the message bubble; `formatExactCount` and `toDecimalAmount`.

Risk: **Medium.** The wizard autosaves: `StepperContext status` must announce the same saves.

Screenshots: each wizard step, review step, consignment agreement and messages, upload drop areas,
category picker (desktop and phone), export confirm and history; 1440 and 375, light and dark.

Parallel: yes. Waits for K7, K9 and #2163.

## 8. Bid admin — `apps/web/src`

### BA1. Saleroom display and clerk on display tokens

**12 files · 94 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `features/saleroom/components/display/saleroom-display-bid-feed.tsx` | palette `bg-neutral-900/60` `text-emerald-200/80` ×2; white/black ×7 |
| `features/saleroom/components/display/saleroom-display-board.tsx` | palette `bg-neutral-950` `text-amber-300` `bg-neutral-900` ×9; white/black ×22; spinner / 'Loading…' `Loading…` |
| `features/saleroom/components/display/saleroom-display-clock.tsx` | white/black ×2 |
| `features/saleroom/components/display/saleroom-display-next-lot.tsx` | text-[NNpx] `text-[10px]`; palette `bg-neutral-900/70` `bg-neutral-900/50` `bg-neutral-800` ×4; white/black ×9 |
| `features/saleroom/components/display/saleroom-display-pairing.tsx` | palette `bg-neutral-950` `text-red-300` ×2; white/black ×7 |
| `features/saleroom/components/display/saleroom-display-shell.tsx` | palette `bg-neutral-950`; white/black |
| `features/saleroom/components/display/saleroom-display-standby.tsx` | palette `bg-neutral-900/70`; white/black ×5 |
| `features/saleroom/lib/display-session-status-presentation.ts` | palette `bg-emerald-500/20` `text-emerald-100` `border-emerald-400/40` ×9; white/black ×7 |
| `features/saleroom/hooks/use-clerk-bid-entry.ts` | local formatting `.toFixed(2)` |
| `features/saleroom/lib/display-bid-ticks.ts` | local formatting `.toFixed(2)` |
| `app/admin/(platform)/saleroom/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(platform)/saleroom/[saleId]/loading.tsx` | loading.tsx without PageSkeleton |

Kit to adopt: the K6 `display` scheme, whose tokens equal today's projector colours exactly, so the
swap is pixel-identical (the same proof as wave 1's B1: pixel diff and computed-style probe at 1440
and 1920, dark and light setting); `text-lax-2xs` for "Up next" (10 → 11 px, question 1);
`toDecimalAmount` for the clerk entry and display ticks; staff skeletons for the two saleroom loading
routes.

Risk: **High (live sale).** The projector and the clerk console run the room. Merge on a day with no
sale; rehearse on test with a sale in each state (bidding, fair warning, sold, passed, standby,
pairing).

Screenshots: `/display/<saleId>` in every state at 1920 and 1440; clerk console at 1440 and 375,
light and dark.

Parallel: yes (wave 1, live-sale window). Waits for K6, K7.

### BA2. Impersonation banner, payout settlement, buyer-agent limit, paddle change (security review)

**4 files · 5 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `components/admin/impersonation-banner.tsx` | hand-written button classes; role=alert/status without Notice |
| `components/admin/payout-settlement-workspace.tsx` | 2+ field form without error summary |
| `components/admin/legal-entities/buyer-agents/authorise-buyer-agent-dialog.tsx` | local formatting `.toFixed(2)` |
| `components/admin/change-paddle-dialog.tsx` | 2+ field form without error summary |

Kit to adopt: `NoticeBanner` (K8, a separate module from `Notice`) and `ButtonLink` for the impersonation bar;
`FormErrorSummary` for settlement and paddle change; `formatPenceAsPounds` / `MoneyInput` for the
buyer-agent limit.

Risk: **Medium–high (security).** Impersonation must stay impossible to miss and its exit must keep
working; settlement moves money. Security review required.

Screenshots: impersonation bar on a client page, settlement workspace with errors, paddle change,
buyer-agent limit; 1440 and 375, light and dark.

Parallel: yes (security review). Waits for K8.

### BA3. Loading routes, dialogs and forms, QR codes and sale cover

**22 files · 30 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `app/admin/(finance)/finance/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(finance)/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(platform)/(dashboard)/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(platform)/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(platform)/sales/[id]/(detail)/cover/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(shared)/collections/loading.tsx` | loading.tsx without PageSkeleton |
| `app/admin/(shared)/loading.tsx` | loading.tsx without PageSkeleton |
| `components/admin/admin-client-create-artist-profile-dialog.tsx` | 2+ field form without error summary |
| `components/admin/admin-form-wizard/wizard-draft-save-indicator.tsx` | spinner / 'Loading…' `Loader2` `animate-spin` ×3 |
| `components/admin/atg/atg-sale-link-section.tsx` | 2+ field form without error summary |
| `components/admin/atg/atg-saleroom-link-section.tsx` | 2+ field form without error summary |
| `components/admin/expected-guests/use-expected-guest-actions.tsx` | 2+ field form without error summary |
| `components/admin/legal-entities/tabs/compliance-tab.tsx` | 2+ field form without error summary |
| `components/admin/sale-detail/tabs/use-telephone-booking-actions.tsx` | 2+ field form without error summary |
| `components/admin/sale-lots-tab/emergency-add-lot-dialog.tsx` | local formatting `.toFixed(2)` |
| `components/admin/forms/staff-form-fields.tsx` | local formatting `.toFixed(2)` |
| `components/admin/qr-code/admin-qr-code-button.tsx` | white/black ×2; raw colour `#ffffff` `#111` `#ddd` ×2 |
| `components/admin/qr-code/admin-sale-lot-qr-print-button.tsx` | raw colour `#111` `#ddd` |
| `components/admin/sale-cover/cover-previews.tsx` | rounded-[Npx] `rounded-[2px]`; white/black |
| `components/admin/sale-cover/cover-slot-panel.tsx` | local formatting `.toFixed(2)` |
| `components/admin/sale-cover/focal-keep-editor.tsx` | white/black |
| `components/admin/sale-cover/zoom-stepper.tsx` | local formatting `.toFixed(2)` ×3 |

Kit to adopt: `ListPageSkeleton` / `DetailPageSkeleton` / `FormPageSkeleton` for the seven loading
routes (the shapes stay); `FormErrorSummary` for the forms; `StepperContext status` or `BusyMark` for
"Saving draft…"; the QR tile in a `data-lax-scheme="light"` scope with `bg-lax-surface` (resolves to
`#ffffff`, as B1 did for the standby QR); `readLaxColour` (K8) for the print windows;
`formatPenceAsPounds` / `toDecimalAmount` for form values; `formatDecimal` (K7) for zoom and
strength; on-media tokens for the cover previews.

Risk: **Medium.** QR codes must still scan on paper and on screen.

Screenshots: each loading route, each dialog with errors, QR button and print preview, sale cover
editor; 1440 and 375, light and dark.

Parallel: yes. Waits for K6, K7, K8.

### BA4. View models: kit formatters, MetricCell and status presets

**9 files · 13 findings** · all under `apps/web/src/`

| File | Findings |
|---|---|
| `lib/admin/audit/audit-event-detail.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×4 |
| `lib/admin/build-snapshot-kpi-tile.ts` | older `kpi-tile` |
| `lib/admin/build-trend-kpi-tile.ts` | older `kpi-tile` |
| `lib/admin/detail-board/types.ts` | older `kpi-tile` |
| `lib/admin/kpi-row-tile.types.ts` | older `kpi-tile` |
| `lib/admin/private-sales/private-sales.vm.ts` | local formatting `.toFixed(2)` |
| `lib/admin/sale-cover/cover-previews.ts` | local formatting `.toFixed(2)` |
| `lib/admin/submissions/accept-proposal-form.ts` | local formatting `.toFixed(2)` |
| `lib/admin/submissions/submission-header-badges.ts` | older `dot-status-pill` |

Kit to adopt: `metricCellFromKpiTile` (K9) so the KPI builders keep their output and the renderers
keep working; the dot-pill `defineStatusMap` preset (K9) for submission badges; kit `formatMoney` for
the audit event detail (question 8); `formatPercent` / `formatDecimal` (K7) for basis points,
contrast ratio and rate.

Risk: **Low–medium.** Unit tests on every formatted string.

Screenshots: dashboard metrics, submission header, audit event detail, private sales list; 1440 and
375, light and dark.

Parallel: yes. Waits for K7, K9.

## 9. lax art — `apps/art/src`

### AR1. Home, catalogue, editorial and help pages: ButtonLink

**16 files · 18 findings** · all under `apps/art/src/`

| File | Findings |
|---|---|
| `app/art-hub/page.tsx` | buttonVariants() ×2 |
| `components/home/art-home-page.tsx` | buttonVariants() |
| `components/home/art-featured-artists.tsx` | buttonVariants() |
| `components/catalogue/art-artworks-catalogue-page.tsx` | buttonVariants() |
| `components/artwork/art-artwork-mobile-gallery.client.tsx` | buttonVariants() |
| `components/editorial/art-editorial-card.tsx` | buttonVariants() |
| `components/editorial/art-stories-index.tsx` | buttonVariants() |
| `components/editorial/editorial-block-renderer.tsx` | buttonVariants(); also older `accordion` → `Disclosure` (after #2163) |
| `components/help/art-help-article.tsx` | buttonVariants() |
| `components/help/art-help-index.tsx` | buttonVariants() |
| `components/help/art-help-search-band.tsx` | buttonVariants(); older `input` |
| `components/header/art-mobile-auth-section.tsx` | buttonVariants() |
| `components/enquiry/art-enquiry-confirmation.tsx` | buttonVariants() |
| `components/artist-application/for-artists-page.tsx` | buttonVariants() |
| `components/search/art-search-browse-card.tsx` | buttonVariants() |
| `components/search/art-search-results.tsx` | buttonVariants() |

Kit to adopt: `ButtonLink` (safe in server components) for every `buttonVariants()` link; `Field` +
`TextInput` for the help search; `Disclosure` for the editorial accordion block (after #2163).

Risk: **Medium.** lax art has no route budget, but these are its most visited pages.

Screenshots: lax art home, art hub, catalogue, stories, story with accordion block, help index and
article, for artists, search results; 1440 and 375, light and dark.

Parallel: yes. Waits for #2163 (one file).

### AR2. Search, filters and enquiry forms on the kit

**7 files · 12 findings** · all under `apps/art/src/`

| File | Findings |
|---|---|
| `components/catalogue/artwork-catalogue-filter-body.tsx` | older `input`, `label` ×2; also older root `Accordion` → `Disclosure` (after #2163) |
| `components/search/art-search-filters.client.tsx` | older `input`, `label` ×2; also older root `Accordion` → `Disclosure` (after #2163) |
| `components/search/art-search-form.tsx` | buttonVariants(); older `input` |
| `components/search/art-search-sort.client.tsx` | older `select` |
| `components/enquiry/art-enquiry-form.client.tsx` | older `input`; 2+ field form without error summary |
| `components/enquiry/art-general-enquiry-body.client.tsx` | older `label`, `select` ×2 |
| `components/favorites/art-artist-follow-control.client.tsx` | role=alert/status without Notice |

Kit to adopt: `Field`, `TextInput`, `NativeSelect` / `SelectMenu`; `Disclosure` for the filter
groups (after #2163); `ErrorSummary` + `useFormErrors` for the enquiry form; `NoticeLive` for the
follow error.

Risk: **Medium.** Enquiries are a sales lead: check every error path and the success state.

Screenshots: search with filters open (desktop and phone sheet), sort, catalogue filters, enquiry
form (empty, errors, sent), follow artist error; 1440 and 375, light and dark.

Parallel: yes. Waits for #2163.

### AR3. Artist application, account and structured data

**4 files · 5 findings** · all under `apps/art/src/`

| File | Findings |
|---|---|
| `components/artist-application/application-agreement-step.tsx` | older `checkbox` |
| `components/artist-application/application-fields.tsx` | older `input` |
| `app/account/page.tsx` | older `alert`, `button` ×2 |
| `lib/seo/art-structured-data.ts` | local formatting `.toFixed(2)` |

Kit to adopt: `Checkbox`, `Field` + `TextInput`, `Notice`, `Button`; `toDecimalAmount` for the
schema.org price (must stay "1234.50": no grouping, no symbol).

Risk: **Low–medium.** Structured data checked with a rich-results test before and after.

Screenshots: artist application steps, lax art account page; 1440 and 375, light and dark.

Parallel: yes. Waits for K7.

## 10. LAX Admin — `apps/shop-admin/src`

### LA1. Orders, fulfilment and enquiries

**7 files · 7 findings** · all under `apps/shop-admin/src/`

| File | Findings |
|---|---|
| `components/orders/order-actions.client.tsx` | role=alert/status without Notice |
| `components/orders/order-list.client.tsx` | local formatting `.toFixed(2)` |
| `components/orders/confirm-print-dialog.client.tsx` | 2+ field form without error summary |
| `components/orders/fulfilment-section.client.tsx` | 2+ field form without error summary |
| `server/domain/order-list.vm.ts` | local formatting `new Intl.NumberFormat` |
| `components/enquiries/enquiry-conversation.client.tsx` | 2+ field form without error summary |
| `components/settings/print-parties-panel.client.tsx` | 2+ field form without error summary |

Kit to adopt: `Notice` for order action errors; `FormErrorSummary` for print confirmation,
fulfilment, enquiry reply and print parties; `formatStaffNumber` for counts; `toDecimalAmount` for
the CSV export column (output unchanged).

Risk: **Medium.** Orders and print jobs are customer-facing outcomes.

Screenshots: order list and detail, fulfilment, confirm print, enquiry conversation, print parties;
1440 and 375, light and dark.

Parallel: yes. Waits for K7.

### LA2. Sign-in and loading routes (security review)

**4 files · 4 findings** · all under `apps/shop-admin/src/`

| File | Findings |
|---|---|
| `app/login/page.tsx` | role=alert/status without Notice |
| `app/(staff)/editorial/featured/loading.tsx` | loading.tsx without PageSkeleton |
| `app/(staff)/framing/loading.tsx` | loading.tsx without PageSkeleton |
| `app/(staff)/settings/delivery-regions/loading.tsx` | loading.tsx without PageSkeleton |

Kit to adopt: `Notice` for the sign-in error; `ListPageSkeleton` (custom rows kept) for the three
loading routes.

Risk: **Medium (security).** Staff sign-in: reviewer confirms the error does not say which part was
wrong and nothing else changes.

Screenshots: sign-in (empty, error), the three loading routes; 1440 and 375, light and dark.

Parallel: yes (security review).

### LA3. Catalogue dialogs, prices and release alerts

**13 files · 14 findings** · all under `apps/shop-admin/src/`

| File | Findings |
|---|---|
| `components/artist-applications/accept-artist-application-dialog.client.tsx` | 2+ field form without error summary |
| `components/artists/artist-create-dialog.client.tsx` | 2+ field form without error summary |
| `components/artworks/edition-framing-card.client.tsx` | local formatting `.toFixed(2)` |
| `components/artworks/edition-runs/proof-listing-dialog.client.tsx` | 2+ field form without error summary |
| `lib/admin-detail-format.ts` | local formatting `new Intl.NumberFormat` `style: "currency"` ×2 |
| `lib/delivery-quotes.ts` | local formatting ``£${` |
| `lib/delivery-regions.ts` | local formatting ``£${` |
| `lib/framing-form.ts` | local formatting ``£${` |
| `lib/merchandise-form.ts` | local formatting ``£${` |
| `lib/offer-at-auction-form.ts` | local formatting `.toFixed(2)` |
| `lib/zoho-price.ts` | local formatting `.toFixed(2)` |
| `server/domain/release-alert-metrics.ts` | local formatting `new Intl.NumberFormat` |
| `server/domain/release-alert-sends.vm.ts` | local formatting `new Intl.NumberFormat` |

Kit to adopt: `FormErrorSummary` for the four dialogs; `formatStaffMoney` for every `` `£${…}` ``
label and the detail formatter; `formatStaffNumber` for counts; `formatPenceAsPounds` /
`toDecimalAmount` for form values and the Zoho price comparison (comparison logic unchanged).

Risk: **Low–medium.** Unit tests on each price string.

Screenshots: accept artist application, create artist, edition framing card, proof listing, delivery
regions, release alert metrics; 1440 and 375, light and dark.

Parallel: yes. Waits for K7.

## 11. lax account — `apps/account/src`

### AC1. Payout card, data export, selling and shell (security review)

**7 files · 12 findings** · all under `apps/account/src/`

| File | Findings |
|---|---|
| `components/selling/payout-account-card.client.tsx` | raw colour `#0f766e` `#181a1a` `#ffffff` ×4 |
| `components/data-export-ready-actions.client.tsx` | older `input`; 2+ field form without error summary |
| `components/selling/selling-no-access.tsx` | older `access-denied-state` |
| `components/shell/account-menu-sheet.client.tsx` | white/black |
| `app/layout.tsx` | raw colour `#ffffff` `#121414` ×2 |
| `lib/format-money.ts` | local formatting `.toFixed(2)` |
| `server/domain/selling/selling-sales.vm.ts` | local formatting `.toFixed(2)` |

Kit to adopt: Stripe appearance fallbacks from `@auction/branding/stripe-appearance` (K8) for the
payout card; `Field` + `TextInput` and `ErrorSummary` for the data export confirmation; lax
`AccessDeniedState`; the `Drawer`'s own scrim (`bg-lax-scrim`) for the menu sheet; `laxViewport()`
from `@auction/branding` for the theme colours; `formatMoney` for display amounts (today "12.50 GBP";
the kit prints "£12.50" — a visible change, listed in the PR) and `toDecimalAmount` for the selling
view model's values.

Risk: **Medium–high (security, payments).** Payout details and personal data export. Security review
required.

Screenshots: payouts, selling (with and without access), data export ready, account menu sheet;
1440 and 375, light and dark.

Parallel: yes (security review). Waits for K7, K8.

## 12. lax shop — `apps/shop/src`

### SH1. Checkout form error summary (security review)

**1 file · 1 finding** · `apps/shop/src/`

| File | Findings |
|---|---|
| `components/checkout/checkout-form.tsx` | 2+ field form without error summary |

Kit to adopt: `ErrorSummary` + `useFormErrors`: on submit with errors, the summary takes focus and
lists each field; inline errors stay.

Risk: **High (payment).** The checkout is the shop's revenue path. Payment fields and their errors
from the payment provider must keep working; no change to what is posted. Security review required.

Screenshots: checkout (empty submit, each field error, payment error, success hand-off); 1440 and 375,
light and dark.

Parallel: yes (security review).

### SH2. Artwork viewer, basket panel, order problem, structured data, filters

**5 files · 4 findings** · all under `apps/shop/src/` · 1 file moves an older part only

| File | Findings |
|---|---|
| `components/artwork/artwork-image-viewer.client.tsx` | older `dialog` |
| `components/artwork/basket-added-panel.client.tsx` | older `sheet` |
| `lib/account/order-problem.ts` | local formatting `new Intl.NumberFormat` |
| `lib/seo/artwork-structured-data.ts` | local formatting `.toFixed(2)` |
| `components/catalogue/artwork-catalogue-filter-body.tsx` | older root `Accordion` → `Disclosure` (after #2163) |

Kit to adopt: `FullScreenDialog` for the artwork viewer; `Drawer` / `DrawerPanel` for the basket
panel; `formatExactCount` for the character limit; `toDecimalAmount` for the schema.org price;
`Disclosure` for the catalogue filters (after #2163).

Risk: **Medium.** Adding to basket is a sales path.

Screenshots: artwork viewer, basket added panel, order problem form, catalogue filters; 1440 and 375,
light and dark.

Parallel: yes. Waits for K7 and #2163.

## 13. Guardrails

### G1. Detector refinements, data exemptions, baseline lowered

Files: `scripts/kit-adoption-rule.mjs`, `scripts/kit-adoption-rule.test.mjs`,
`scripts/kit-adoption-baseline.json`.

- Detector: a `<input type="hidden">` is not a field; a `Field` and the control inside it count once;
  `Loading…` as a skeleton's `label` is not a spinner; an `sr-only` live region is not a message box.
  Each with a passing and a failing fixture.
- Exemptions (in `EXEMPT_FILES`, each with its reason): sample pictures on the staff kit page,
  lax art's dev-only test picture, and frame finish swatches in LAX Admin (product data, not theme).
- `--write-baseline` to lower every count that dropped (including `palette-item-badge.tsx`).

App files it clears without editing them (they are in no other PR):

| File | Findings |
|---|---|
| `apps/web/src/components/admin/event-rsvps/check-in-scan-tab.tsx` (Bid admin) | 2+ field form without error summary; false positive: `Field` + `TextInput` counted as two fields |
| `apps/web/src/components/onboarding/buyer-interests-form.tsx` (lax bid) | 2+ field form without error summary; false positive: hidden inputs and one checkbox group |
| `apps/web/src/components/admin/kit/sheet-artist-menu.tsx` (Bid admin) | raw colour `#cbbba4` `#7a5c3e` `#e9e5dd` ×6; exempt: sample pictures on the staff kit page (data, not theme) |
| `apps/art/src/app/dev/artwork-viewer/image/picture-svg.ts` (lax art) | raw colour `rgba(255,255,255,0.45)` `rgba(255,255,255,0.8)` `#fff` ×3; exempt: dev-only generated test picture |
| `apps/shop-admin/src/server/domain/framing-catalogue.vm.ts` (LAX Admin) | raw colour `#1d1d1d` `#f6f5f1` `#b48b5a` ×3; exempt: frame finish swatches are product data |

Risk: **Low.** Scripts only; the detector tests guard against new false negatives.

### G2. Ratchet the older parts and switch to strict lower

After wave 3. Files: `scripts/kit-adoption-rule.mjs` (+ test), `scripts/check-kit-adoption.mjs`,
`scripts/kit-adoption-baseline.json`, `.github/workflows/ci.yml`, `docs/design/lax-kit-reference.md`,
`docs/design/motion-coverage.md`.

- Add `wizard-progress`, `wizard-nav`, `wizard-context-strip`, `timeline-stages`, `accordion`,
  `collapsible`, `marketing-pagination` to `OLDER_MODULES`, and count the root `Accordion` import from
  `@auction/ui` like the root `Button`. Their counts are zero by then, so the baseline needs no raise.
- CI runs `pnpm lint:kit-adoption -- --strict-lower`, so a migrated file must lower its count.
- Kit reference §6 and the motion doc updated to say what moved.

## 14. Risks

| Risk | Where | Mitigation |
|---|---|---|
| Home start-up JS moves | BP1, BP2; any PR touching a shared module | ±1 B rule and size report on every PR (§5); drop the file rather than spend budget |
| Live sale disturbed | BP3, BA1 | merge on a day with no sale closing; rehearsal sale on test; pixel-identical display via display tokens; no change to timers, bid flow or announcements |
| Sign-in or payment regression | SH1, BP5, BP6, AC1, LA2, BA2 | security review before merge; no change to posts, redirects, tokens, logging; error focus and announcements tested |
| Visible change from token snapping | pxText 9/10 → 11, radius 5.33/24/2 px, on-media colours | listed per PR with before/after shots; design sign-off (question 1) |
| `#2163` changes `Disclosure` | every `accordion`/`collapsible` move | those PRs start after #2163 merges |
| Contrast over pictures | BP3, BP4, BA3 | check on the darkest and lightest picture; tokens carry contrast tests (K6) |
| Formatter output drifts | BP2, BA4, LA3, AC1 | snapshot tests of every caller format; changes (true minus, "£12.50") listed and signed off |
| Detector change hides real findings | G1 | fixtures for each rule, and each exemption has a written reason |

## 15. Open questions, with a recommended choice

1. **Pixel-identical, or snap to the nearest token?** Wave 1 kept pixels; what is left mostly differs
   by a pixel or a shade (9/10 px text, 5.33/24/2 px radius, `white/50`).
   **Recommended:** snap, with before/after shots in the PR and design sign-off; the projector keeps
   its exact values through the display tokens.
2. **Home ±1 B — keep it?** **Recommended:** keep it. Split Home into BP1 (server) and BP2 (client),
   pay for class swaps with the formatter de-duplication, and leave a file on `main` rather than
   spend budget. Add a server-only button to the kit only if `ButtonLink` alone cannot stay inside
   ±1 B.
3. **Tab panel fade?** **Recommended: yes** (K5), as decided in §4.
4. **Kit image component?** **Recommended: no**, as decided in §4; add the on-media tokens instead.
5. **False positives: change the detector, or edit the app?** **Recommended:** the detector (G1),
   with fixtures; data colours are exempt by name with a reason; never raise the baseline.
6. **Saleroom display: restyle now?** **Recommended:** no. Display tokens equal to today's values
   now (BA1); a projector redesign is its own design task.
7. **The ~110 files on K1/K2 gap modules (`record-row`, `surface`, `typography` …)?**
   **Recommended:** a third plan after this wave, with G2 extended to count them once their files
   reach zero, area by area.
8. **Audit event money format** (hyphen minus, `JP¥10` for 1000 minor units) vs the kit (true
   minus, `JP¥1,000`). **Recommended:** adopt the kit output; the old output is a bug for zero-decimal
   currencies. Note it in BA4.
9. **Access-denied copy** ("don't" vs the staff kit's "don’t"). **Recommended:** the lax
   `AccessDeniedState` keeps today's copy (no copy change in a kit swap); align the wording in a
   separate copy PR.
