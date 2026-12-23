# lax bid and Bid admin: LAX kit adoption plan

Scanned on `main` at `522c6211` (2026-12-15). Progress is in the status table below.

This plan moves every non-test file under `apps/web/src` that still hand-builds a kit element onto the
shared LAX kit, in pull requests of at most ~35 files with **no file in two PRs**, ordered by user
impact. The lax bid Home route gets its own PR because its start-up JS is budgeted and must not grow.
A final guardrail PR (C) turns the scan into a ratchet so the counts can only go down, in every app.

## Status

| PR | Pull request | State |
|---|---|---|
| B1 | #2135 | Merged |
| B2 | #2136 | Merged |
| B3 | #2133 | Merged |
| A2 | #2137 | Merged |
| A3 | #2160 | Merged |
| A4 | #2132 | Merged |
| A5 | #2134 | Merged |
| A6 | #2144 | Merged |
| A7 | #2143 | Merged |
| A8 | #2139 | Merged |
| A9 | #2141 | Merged |
| A10 | #2138 | Merged |
| A11 | #2140 | Merged |
| C | #2131 | Merged |
| A1 | — | Open: waits until it can keep Home start-up JavaScript unchanged |

A3 follow-up: the global lot list "Scheduled" badge still uses the info dot from the shared status
resolver (`lib/presenters/status/resolver.ts`). It moves to a neutral ring together with A1.

## 1. Scope

| Surface | Folders (under `apps/web/src/`) |
|---|---|
| **lax bid public** | everything outside the Bid admin folders: `app/(marketing)`, `app/(client)`, `app/(task)`, `components/**` (except `components/admin`), `lib/**` (except `lib/admin`) |
| **Bid admin** | `app/admin`, `components/admin`, `lib/admin`, `features/saleroom`, `app/display` |

Excluded from the scan: `*.test.ts(x)`, `*.spec.ts(x)`, `*.d.ts`, `src/test/**`, `__tests__`, fixtures folders.
4 further files are exempt by design (listed in §8).

## 2. The kit we are adopting

| Need | Kit piece | Where |
|---|---|---|
| Buttons and links | `Button`, `ButtonLink`, `TextLink`, `InlineTextLink` (`buttonVariants` only inside the kit) | `packages/ui/src/lax/button.tsx`, `button-link.tsx`, `text-link.tsx`, `inline-text-link.tsx` |
| Form errors | `ErrorSummary` + `useFormErrors`; rule `formShowsSummary` / `SUMMARY_MIN_FIELDS`: a one-field form shows the inline error only, a form with 2+ fields shows the summary **and** inline errors | `packages/ui/src/lax/error-summary.tsx`, `use-form-errors.ts`, `form-errors-rule.ts`; marketing wrapper `packages/marketing-ui/src/marketing-form-error-summary.tsx`, `use-marketing-form-errors.ts`; staff `FormErrorSummary` in `packages/staff-ui` |
| Messages | `Notice`, `NoticeLive`, `DismissibleNotice`, `notify` / `Toaster` | `packages/ui/src/lax/notice.tsx`, `notice-live.tsx`, `dismissible-notice.tsx`, `notify.ts`, `toaster.tsx` |
| Loading | `PageSkeleton` (variants `grid`, `table`, `detail`, `split`, `dashboard`, or custom children), `Skeleton` | `packages/ui/src/lax/page-skeleton.tsx`, `skeleton.tsx`; staff `ListPageSkeleton` / `DetailPageSkeleton` / `FormPageSkeleton` in `packages/staff-ui` |
| Empty states | `EmptyState`, `EmptyStateAction` | `packages/ui/src/lax/empty-state.tsx`, `empty-state-action.tsx` |
| Overlays and choices | `Dialog`, `ConfirmDialog`, `FullScreenDialog`, `Drawer` / `DrawerPanel`, `RadioGroup` / `Radio` / `RadioOption`, `Menu`, `Tooltip` | `packages/ui/src/lax/dialog.tsx`, `confirm-dialog.tsx`, `full-screen-dialog.tsx`, `drawer.tsx`, `drawer-panel.tsx`, `radio-group.tsx`, `radio-option.tsx`, `menu.tsx`, `tooltip.tsx` |
| Status | `StatusBadge`, `MappedStatusBadge`, `defineStatusMap`, `Count` | `@auction/ui/lax/status-badge` (`packages/ui/src/lax/status-badge.ts`), `packages/ui/src/lax/count-badge.tsx` |
| Money, numbers, dates | `formatMoney`, `formatMajorMoney`, `formatGbpWhole`, `formatPriceRange`, `formatEstimateRange`; `formatCount`; datetime formatters | `packages/ui/src/lib/money.ts`, `money-format.ts`; `packages/ui/src/lax/count.ts`; `packages/ui/src/lib/datetime/format.ts` |
| Type scale | `text-lax-2xs` (11), `text-lax-12/13/14/16/18/20/24/28/32/40` | `packages/ui/src/lax/theme.css` |
| Public site pieces | page shells, headers, forms, filters, cards, accordions, rails | `packages/marketing-ui/src` |
| Staff kit | list/detail/form templates, `DataTable`, `FormErrorSummary`, `MetricCell` / `MetricStrip`, `PageHeader`, `DateInput` … | `packages/staff-ui/src` |

## 3. How the scan was done

A Node script walked every non-test `.ts`/`.tsx` file under `apps/web/src` (comments stripped) and recorded:

| Check | Rule used |
|---|---|
| `buttonVariants()` | any call outside the kit |
| Hand-written button classes | a `<a>`, `<Link>` or `<button>` whose `className` has `inline-flex` + `rounded*` + `px-*` + a `bg-*`/`border` + a height/`py-*` |
| Hand-rolled pill | a `<span>/<div>/<p>/<li>` with `rounded-full` + small `px-`/`py-` + `text-xs`/`text-[1Npx]`/`text-lax-2xs|12` + `bg-*` |
| Older badge imports | `@auction/ui/components/{badge,status-badge,dot-status-pill,live-badge,lot-auction-type-pill}` |
| `text-[NNpx]` | every arbitrary pixel size; `*` marks a size that is **not** on the lax scale |
| Colours | Tailwind palette scales (`slate…rose`-NNN), the app's older `brand-NNN` scale (fixed hex in `src/app/globals.css`, no dark-mode pair), `white`/`black` utilities, raw `#hex` and `rgb()/hsl()` literals |
| Local formatting | `new Intl.NumberFormat(`, `.toLocaleString(`, `.toFixed(0|2)`, `"£" +`, `` `£${` ``, `style: "currency"` |
| Spinners | `animate-spin`, `Loader2`, `<Spinner`, literal `Loading...`/`Loading…` |
| Loading routes | every `loading.tsx`, following local imports 4 levels deep: does it reach `PageSkeleton`/`ListPageSkeleton` (staff-ui skeletons count as compliant in admin)? |
| Older imports | `@auction/ui/components/*` modules that **have** a kit replacement (dialog, sheet, bottom-sheet, skeleton, alert, radio-group, badge family, button, input, label, password-input, checkbox, select, tooltip, dropdown-menu, progress, kpi-tile, stat-strip, file-upload-trigger, live-dot, access-denied-state). Modules **without** a replacement are kit gaps (§6). |
| Messages | `role="alert"` / `role="status"` in a file that does not use `Notice` |
| Forms | a file with `<form>` and 2+ field elements and no `ErrorSummary`/`FormErrorSummary`/`useFormErrors`/`useMarketingFormErrors` (fields rendered by child components are not counted, so this is a floor) |

These are heuristics: each PR author confirms every finding in the file before changing it, and
drops any false positive from the PR description rather than "fixing" it.

## 4. Counts

| Finding | lax bid public files | occurrences | Bid admin files | occurrences | of which Home client bundle files |
|---|--:|--:|--:|--:|--:|
| buttonVariants() | 9 | 12 | 0 | 0 | 1 |
| hand-written button classes | 5 | 7 | 2 | 2 | 1 |
| hand-rolled pill | 7 | 8 | 0 | 0 | 2 |
| older badge import | 10 | 10 | 2 | 2 | 3 |
| text-[NNpx] | 13 | 22 | 2 | 3 | 1 |
| Tailwind palette colour | 1 | 6 | 7 | 28 | 1 |
| older brand-NNN colour scale | 13 | 23 | 0 | 0 | 4 |
| white/black utility | 19 | 48 | 11 | 66 | 1 |
| raw hex/rgb | 4 | 13 | 3 | 11 | 1 |
| local money/number formatting | 22 | 44 | 39 | 51 | 4 |
| spinner / 'Loading…' text | 16 | 48 | 2 | 4 | 2 |
| loading.tsx without PageSkeleton | 41 | 41 | 0 | 0 | 0 |
| older @auction/ui/components import | 71 | 81 | 6 | 6 | 5 |
| role=alert/status without Notice | 24 | 24 | 2 | 2 | 3 |
| 2+ field form without error summary | 8 | 8 | 14 | 14 | 0 |
| **Distinct files with at least one finding** | **223** | | **75** | | **22** |

Notes:
- Loading routes: of 153 `loading.tsx` files, 51 are lax bid public — 10 already reach `PageSkeleton`;
  the other 41 use the older `Skeleton` (23), hand-rolled `lax-skeleton` pulse divs (15) or hand-composed lax `Skeleton` (3).
  All 102 Bid admin loading routes are compliant (96 `PageSkeleton`, 6 staff-ui skeletons).
- Older `@auction/ui/components` imports **with no kit replacement** (kit gaps, §6): 38 modules in 135 files.
- `text-[NNpx]` sizes off the lax scale: 10 px (×14), 9 px, 17 px, 26 px and 34 px (×1 each). 11/12/13/32 px are on the
  scale and only need the token name (`text-lax-2xs`, `text-lax-12`, `text-lax-13`, `text-lax-32`).

## 5. The Home route and its JS budget

Traced from `app/layout.tsx`, `app/(marketing)/layout.tsx`, `app/(marketing)/(home)/page.tsx`,
`app/(marketing)/(home)/loading.tsx`, `app/(marketing)/error.tsx`, `app/(marketing)/not-found.tsx`,
`app/error.tsx` and `app/not-found.tsx`, following `@/` and relative imports (type-only imports skipped).
A module is in the **client bundle** when it has `"use client"` or is imported from one.

- 607 modules are in Home's client module graph (760 reachable in total). The graph
  over-counts barrels that tree-shaking drops; confirm with the route size report.
- **22 client-bundle files have findings**, plus 8 Home-route server files. All 30 are in **PR A1** and
  in no other PR.
- Budget: `scripts/route-js-baseline.json` → `apps/web /(marketing)/(home)/page`: 399.7 KB gzip
  (target 300 KB, tolerance 1 KB), checked by `scripts/check-route-js-budget.mjs`. A1 must not raise it.
- Any later PR that changes a component imported by Home (for example `components/lot-card/*`,
  `components/layout/palette/*`, `lib/ui/format.ts`) must attach the Home size report, even if the file is
  not in this list.

## 6. Kit gaps — add to the kit first

Older `@auction/ui/components/*` modules still imported by `apps/web/src` that have **no** lax kit
replacement. These files are *not* in the PR file lists below (several overlap with them); they move
in a second wave, after the kit piece exists.

| Older module | Public files | Admin files | Closest existing piece | Proposed kit addition |
|---|--:|--:|---|---|
| `record-row` | 28 | 0 | staff-ui `RecordImage`/`RecordThumbnail` (images only) | `RecordRow` in `@auction/ui/lax` (K1) |
| `surface` | 21 | 0 | none | `Surface` in `@auction/ui/lax` (K1) |
| `typography` | 19 | 0 | `text-lax-*` scale, `pageTitleClass` | none — replace with classes (K1 decision) |
| `inline-action-menu` | 8 | 0 | lax `Menu`; staff-ui `OverflowMenu` | `InlineActionMenu` preset on `Menu` (K2) |
| `media-placeholder` | 5 | 2 | none | move to `@auction/marketing-ui/media` (K4) |
| `command` | 7 | 0 | lax `SearchPalette` (whole palette only) | slots on `SearchPalette`; header palette moves in a Home-budgeted PR (K4) |
| `popover` | 7 | 0 | none | `Popover` (K2) |
| `wizard-progress` | 6 | 0 | none | `Stepper` (K3) |
| `form` | 6 | 0 | lax `Field` + `useFormErrors` (no react-hook-form wiring) | RHF adapter for `useFormErrors` (K4) |
| `media-placeholder-labels` | 4 | 2 | none | move with `media-placeholder` (K4) |
| `radio-card-group` | 5 | 0 | lax `RadioOption`, `PresetCards` | `RadioCardGroup` (K2) |
| `lax-illustration` | 5 | 0 | lax `EmptyState`, `status-illustration.ts` names | export `LaxIllustration` from `@auction/ui/lax` (K4) |
| `accordion` | 4 | 0 | marketing-ui `MarketingDetailAccordion` (public marketing only) | `Disclosure`/`Accordion` (K3) |
| `carousel` | 3 | 0 | marketing-ui `MarketingRevealCarousel`, `MarketingHorizontalRail` | none — use marketing-ui (wave 3) |
| `countdown` | 3 | 0 | none | `Countdown` (K3) |
| `collapsible` | 3 | 0 | marketing-ui accordions | `Disclosure` (K3) |
| `section-header` | 2 | 0 | marketing-ui `MarketingSectionHeader` | none — use marketing-ui (wave 3) |
| `filter-row` | 2 | 0 | lax `FilterChips` / `ListToolbar` | none — use lax (wave 3) |
| `combobox` | 2 | 0 | staff-ui `EntityPicker` (staff only) | `Combobox` (K2) |
| `toc-nav` | 2 | 0 | marketing-ui `legal/legal-toc` | none — use marketing-ui (wave 3) |
| `timeline-stages` | 1 | 0 | none | `Stepper` (K3) |
| `floating-label-input` | 1 | 0 | lax `Field` + `TextInput` | none — use lax (wave 3) |
| `page-header` | 1 | 0 | `DashboardPage` (app), staff-ui `PageHeader` | none (wave 3) |
| `inset-group` | 1 | 0 | none | `RecordRow` group (K1) |
| `list-row` | 1 | 0 | none | `RecordRow` (K1) |
| `wizard-context-strip` | 1 | 0 | none | `Stepper` (K3) |
| `wizard-nav` | 1 | 0 | none | `Stepper` (K3) |
| `field-variant` | 1 | 0 | lax `Field` | none — use lax (wave 3) |
| `upload-progress` | 1 | 0 | lax `ProgressBar` | none — use lax (wave 3) |
| `date-picker` | 1 | 0 | staff-ui `DateInput` (staff only) | lax `DateInput` (K2) |
| `marketing-pagination` | 1 | 0 | none | `Pagination` (K3) |
| `scroll-row` | 1 | 0 | marketing-ui `MarketingHorizontalRail` | none — use marketing-ui (wave 3) |
| `card` | 1 | 0 | none | `Surface` (K1) |
| `slider` | 1 | 0 | none | `Slider` (K2) |
| `avatar` | 1 | 0 | marketing-ui `LaxAvatar` | none — use marketing-ui (wave 3) |
| `date-time-picker` | 1 | 0 | staff-ui `DateTimeInput` (staff only) | lax `DateInput` + `TimeInput` (K2) |
| `time-picker` | 1 | 0 | none | lax `TimeInput` (K2) |
| `date-range-picker` | 0 | 1 | staff-ui `DateRangeFilter` | none — admin uses staff-ui (wave 3) |

Kit-gap PRs (packages only, no app changes, can run in parallel with every A/B PR):

- **K1 — Layout primitives:** `RecordRow` (also covers `list-row`, `inset-group`), `Surface` (covers `card`),
  and a decision on `typography` (recommended: no component — `text-lax-*` + `pageTitleClass`). Files: `packages/ui/src/lax/record-row.tsx`, `surface.tsx` (+ tests, `index.ts`, `package.json` exports).
- **K2 — Overlays and inputs:** `Popover`, `Combobox`, `InlineActionMenu` preset on `Menu`, `RadioCardGroup`,
  lax `DateInput`/`TimeInput`, `Slider`. Files: `packages/ui/src/lax/popover.tsx`, `combobox.tsx`, `inline-action-menu.tsx`, `radio-card-group.tsx`, `date-input.tsx`, `slider.tsx`.
- **K3 — Flow and time:** `Stepper` (covers `wizard-progress`, `wizard-nav`, `wizard-context-strip`, `timeline-stages`),
  `Countdown`, `Disclosure`/`Accordion`, `Pagination`. Files: `packages/ui/src/lax/stepper.tsx`, `countdown.tsx`, `disclosure.tsx`, `pagination.tsx`.
- **K4 — Media and forms:** move `media-placeholder` (+ labels) to `packages/marketing-ui/src/media/`, export
  `LaxIllustration` from `@auction/ui/lax`, and a react-hook-form adapter for `useFormErrors`
  (`packages/ui/src/lax/use-form-errors-rhf.ts`). The header ⌘K palette (`components/layout/palette/*`, Home
  client bundle) should move onto `SearchPalette` only in its own Home-budgeted PR.

<details><summary>Files importing each gap module</summary>

- `record-row`: `app/(client)/bids/bids-extra-sections.tsx`, `components/dashboard/bids/bid-row.tsx`, `components/dashboard/bids/bids-view.tsx`, `components/dashboard/bids/condition-report-row.tsx`, `components/dashboard/bids/offers/reoffer-offer-rows.tsx`, `components/dashboard/bids/registration-row.tsx`, `components/dashboard/bids/telephone-booking-row.tsx`, `components/dashboard/private-sales/private-sale-rows.tsx`, `components/dashboard/purchases/purchase-row.tsx`, `components/dashboard/purchases/purchases-view.tsx`, `components/dashboard/seller/collection-view.tsx`, `components/dashboard/seller/consignment-row.tsx`, `components/dashboard/seller/consignments-view.tsx`, `components/dashboard/seller/seller-reoffer-rows.tsx`, `components/dashboard/seller/sold-and-payouts-view.tsx`, `components/dashboard/watchlist/watching-searches-list.tsx`, `components/dashboard/watchlist/watching-view.tsx`, `components/legal-entity/member-list.tsx`, `components/legal-entity/members/member-row.tsx`, `components/legal-entity/members/pending-invitations.tsx`, `components/organisation-team/access-requests-panel.tsx`, `components/organisation-team/agreement-documents.tsx`, `components/organisation-team/statement-documents.tsx`, `components/organisation-team/who-can-bid-view.tsx`, `components/organisations/account-list.tsx`, `components/organisations/invitation-list.tsx`, `components/organisations/organisation-recovery-panel.tsx`, `components/pay/pay-lots-panel.tsx`
- `surface`: `app/(client)/compliance/source-of-funds/sof-compliance-client.tsx`, `app/(client)/organisation/page.tsx`, `app/(client)/organisations/invitations/accept/[token]/page.tsx`, `app/(client)/organisations/invitations/review/[id]/page.tsx`, `components/auth/auth-layout.tsx`, `components/connect/connect-status-header.tsx`, `components/connect/connect-workspace-skeleton.tsx`, `components/connect/connect-workspace.tsx`, `components/dashboard/artist-change-request-form.tsx`, `components/dashboard/compliance/sof-progress-stepper.tsx`, `components/dashboard/payments/payment-row-card.tsx`, `components/dashboard/primitives/dashboard-list-row-card.tsx`, `components/dashboard/primitives/dashboard-section.tsx`, `components/dashboard/seller/consignment-agreement-panel.tsx`, `components/dashboard/seller/consignment-checklist.tsx`, `components/dashboard/seller/unsold-lot-choice-panel.tsx`, `components/dashboard/settings-chrome-layout.tsx`, `components/dashboard/submission-wizard/submission-wizard.tsx`, `components/legal-entity/stopped-member-bids-section.tsx`, `components/organisations/organisation-document-list.tsx`, `components/organisations/organisation-recovery-panel.tsx`
- `typography`: `app/(client)/organisation/payouts/page.tsx`, `app/(task)/onboarding/organisation/org-onboarding-shell.tsx`, `components/auth/auth-layout.tsx`, `components/kyc/identity-onboarding-shell.tsx`, `components/marketing/marketing-countdown-panel.tsx`, `components/marketing/marketing-page-hero.tsx`, `components/marketing/marketing-promo-cta.tsx`, `components/sections/press/press-coverage-list.tsx`, `components/sections/press/press-day-media-rail.tsx`, `components/sections/press/press-media-kit-block.tsx`, `components/sections/saleroom/day-gallery/day-gallery-section-header.tsx`, `components/sections/saleroom/hero/saleroom-hero-editorial.tsx`, `components/sections/saleroom/saleroom-catalog-toolbar-row.tsx`, `components/sections/saleroom/saleroom-overview-about.tsx`, `components/sections/saleroom/saleroom-overview-facts.tsx`, `components/sections/saleroom/saleroom-overview-plan-visit.tsx`, `components/sections/saleroom/saleroom-press-coverage.tsx`, `components/sections/saleroom/saleroom-related-auctions.tsx`, `components/ui/typography.tsx`
- `inline-action-menu`: `components/dashboard/bids/bid-row.tsx`, `components/dashboard/notifications/notification-row.tsx`, `components/dashboard/purchases/purchase-row.tsx`, `components/dashboard/seller/collection-view.tsx`, `components/dashboard/seller/consignment-row.tsx`, `components/dashboard/seller/sold-and-payouts-view.tsx`, `components/dashboard/watchlist/watching-searches-list.tsx`, `components/dashboard/watchlist/watching-view.tsx`
- `media-placeholder`: `app/(client)/compliance/source-of-funds/sof-compliance-client.tsx`, `components/layout/artists-menu-aside.tsx`, `components/private-sales/enquiry-upload-field.tsx`, `components/sections/home/sections/home-sale-row.tsx`, `components/ui/media-placeholder.tsx` (Home client), `features/saleroom/components/display/saleroom-display-board.tsx`, `features/saleroom/components/display/saleroom-display-next-lot.tsx`
- `command`: `components/forms/category-picker.tsx`, `components/layout/palette/index.tsx` (Home client), `components/layout/palette/palette-empty-state.tsx` (Home client), `components/layout/palette/palette-group.tsx` (Home client), `components/layout/palette/palette-results.tsx` (Home client), `components/layout/palette/palette-row.tsx` (Home client), `components/layout/palette/palette-search.tsx` (Home client)
- `popover`: `components/forms/category-picker.tsx`, `components/layout/account-switcher/account-switcher-popover.tsx`, `components/layout/acting-as-tooltip.tsx`, `components/layout/tweaks-popover.tsx`, `components/marketing/atg-how-it-works.tsx`, `components/marketing/sale-type-explainer.tsx`, `components/ui/submission-status-badge.tsx`
- `wizard-progress`: `app/(task)/onboarding/organisation/org-onboarding-shell.tsx`, `components/auth/primitives/auth-step-shell.tsx`, `components/dashboard/submission-wizard/submission-wizard.tsx`, `components/dashboard/submission-wizard/wizard-stepper.tsx`, `components/kyc/identity-onboarding-shell.tsx`, `lib/auth/sign-up-persona-options.ts`
- `form`: `components/dashboard/submission-wizard/steps/photos-step.tsx`, `components/dashboard/submission-wizard/submission-wizard.tsx`, `components/ui/rhf-combobox.tsx`, `components/ui/rhf-date-time-picker.tsx`, `components/ui/rhf-select.tsx`, `components/ui/rhf-time-picker.tsx`
- `media-placeholder-labels`: `components/sections/home/sections/home-sale-row.tsx`, `components/sections/press/press-day-media-rail.tsx`, `components/sections/saleroom/hero/saleroom-hero-cover-media.tsx`, `components/sections/saleroom/saleroom-lot-card.tsx`, `features/saleroom/components/display/saleroom-display-board.tsx`, `features/saleroom/components/display/saleroom-display-next-lot.tsx`
- `radio-card-group`: `components/auth/account-onboarding-form.tsx`, `components/dashboard/seller/seller-reoffer-answer.tsx`, `components/dashboard/seller/unsold-lot-choice-panel.tsx`, `components/legal-entity/buyer-agents/authorise-buyer-agent-dialog.tsx`, `lib/auth/sign-up-persona-options.ts`
- `lax-illustration`: `components/illustrations/empty-state-illustrations.tsx`, `components/marketing/marketing-empty-state.tsx`, `components/not-found/not-found-copy.ts`, `components/organisation-home/home-first-run.tsx`, `lib/organisations/invitation-link.vm.ts`
- `accordion`: `components/dashboard/submission-wizard/steps/review-step.tsx`, `components/marketing/sell-journey/sell-photos-section.tsx`, `components/marketing/sell-journey/sell-prepare-section.tsx`, `components/sections/sales/sales-filter-sidebar.tsx`
- `carousel`: `components/gallery/engine/use-gallery-carousel.ts`, `components/gallery/lot-gallery.tsx`, `components/gallery/parts/gallery-hero.tsx`
- `countdown`: `components/marketing/sale-mobile-summary-bar.tsx`, `components/sections/sales/sale-agenda-live-countdown.tsx`, `components/sections/sales/sale-calendar-countdown.tsx`
- `collapsible`: `components/organisation-home/home-role-guide.tsx`, `components/sections/saleroom/saleroom-overview-terms.tsx`, `components/ui/collapsible-section.tsx`
- `section-header`: `app/(client)/organisation/payouts/page.tsx`, `components/marketing/marketing-section-header.tsx`
- `filter-row`: `components/dashboard/filter-row-nav.tsx`, `components/marketing/department/department-filter-row.tsx`
- `combobox`: `components/forms/phone-number-field.tsx`, `components/ui/rhf-combobox.tsx`
- `toc-nav`: `components/marketing/legal-page.tsx`, `lib/marketing/sell-page-toc.ts`
- `timeline-stages`: `app/(client)/organisation/page.tsx`
- `floating-label-input`: `components/auth/primitives/rhf-input.tsx`
- `page-header`: `components/dashboard/primitives/workspace-page-header.tsx`
- `inset-group`: `components/dashboard/settings-inset-nav.tsx`
- `list-row`: `components/dashboard/settings-inset-nav.tsx`
- `wizard-context-strip`: `components/dashboard/submission-wizard/submission-draft-context-strip.tsx`
- `wizard-nav`: `components/dashboard/submission-wizard/wizard-footer.tsx`
- `field-variant`: `components/forms/category-picker.tsx`
- `upload-progress`: `components/forms/upload-item.tsx`
- `date-picker`: `components/legal-entity/buyer-agents/authorise-buyer-agent-dialog.tsx`
- `marketing-pagination`: `components/marketing/marketing-pagination.tsx`
- `scroll-row`: `components/marketing/sell/sell-lot-row.tsx`
- `card`: `components/onboarding/org-onboarding-sidebar.tsx`
- `slider`: `components/sections/sales/sales-price-slider.tsx`
- `avatar`: `components/ui/person-avatar.tsx` (Home client)
- `date-time-picker`: `components/ui/rhf-date-time-picker.tsx`
- `time-picker`: `components/ui/rhf-time-picker.tsx`
- `date-range-picker`: `lib/admin/qr-analytics-range.ts`

</details>

## 7. PR plan

### Summary and order (by user impact)

| # | PR | Files | Surface | Risk | Parallel |
|---|---|--:|---|---|---|
| C | Guardrails: kit-adoption ratchet for every app | 14 (scripts, CI) | all apps | Low | Wave 0, first |
| K1–K4 | Kit gaps (packages/ui, packages/marketing-ui) | packages only | kit | Low–medium | Wave 0, yes |
| A1 | lax bid Home: buttons, badges, colours, formatters and loading on the lax kit (Home JS budget held) | 30 | lax bid public | High | alone (Home budget window) |
| A2 | lax bid sale, lot and bidding pages on the lax kit | 31 | lax bid public | High | yes |
| A3 | Status badges: older dot/live/type pills and Badge → StatusBadge | 8 | lax bid public | Medium | yes, after A1 |
| A4 | lax bid public loading screens on PageSkeleton | 22 | lax bid public | Low–medium | yes |
| A5 | lax bid marketing pages: sell, search, press and newsletter on the lax kit | 16 | lax bid public | Medium | yes |
| A6 | Sign-in, set-password and onboarding on the lax kit | 22 | lax bid public | Medium–high | yes |
| A7 | Step-up dialogs: lax Button and Dialog (security review) | 3 | lax bid public | High (security) | yes (security review) |
| A8 | lax bid account: bids, purchases, watching, collection and settings on the lax kit | 35 | lax bid public | Medium | yes |
| A9 | lax bid account: selling, submissions, exports and buyer agents on the lax kit | 15 | lax bid public | Medium | yes |
| A10 | Organisations, workspace shell and account switcher on the lax kit | 23 | lax bid public | Medium | yes |
| A11 | Shared forms, uploads, connect and charts on the lax kit | 18 | lax bid public | Medium | yes |
| B1 | Bid admin saleroom display and clerk on the staff kit | 11 | Bid admin | High (live sale) | yes |
| B2 | Bid admin dialogs and forms: error summaries, buttons, notices and formatters on the staff kit | 35 | Bid admin | Medium | yes |
| B3 | Bid admin view models: kit money/number formatters and MetricCell/StatusBadge presenters | 29 | Bid admin | Low–medium | yes |
| | **Total** | **298** | | | |

Waves:

1. **Wave 0:** C (guardrail ratchet, snapshot mode) and K1–K4 — packages/scripts only.
2. **Wave 1:** A1 alone in its merge window (Home budget). A7 as soon as a security reviewer is free.
3. **Wave 2:** A2, A3 (after A1), A4, A5, A6, A8, A9, A10, A11, B1, B2, B3 — all in parallel; no shared files.
4. **Wave 3:** gap-module migrations (§6 file lists) per area, then C's stale-entry flip.

Every PR: no behaviour or copy change beyond the kit swap, existing tests green, `pnpm lint:ui-guardrails`,
`pnpm lint:bid-public-kit`, `apps/web` lint (includes `check-colour-utilities.mjs`), and the route size report for
any route whose client files change. Screenshots: before/after, 1440 px and 375 px, light and dark.

### A1. lax bid Home: buttons, badges, colours, formatters and loading on the lax kit (Home JS budget held)

**30 files** · area: lax bid public · 22 in the Home client bundle

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `app/(marketing)/(home)/loading.tsx` | loading.tsx: older Skeleton; Home route (server) |
| `components/analytics/analytics-debug-panel.tsx` | text-[10*px]; palette `text-green-700` `text-green-400` `text-red-700` …; **Home client bundle** |
| `components/gallery/engine/lightbox-styles.ts` | hex/rgb ×1; **Home client bundle** |
| `components/layout/account-menu/as-dropdown-item.tsx` | older `dropdown-menu`; **Home client bundle** |
| `components/layout/account-menu-items.tsx` | brand scale `text-brand-900` `text-brand-800`; **Home client bundle** |
| `components/layout/account-switcher/account-switcher-list.tsx` | hand-rolled pill; spinner / 'Loading…' text ×3; role=alert/status without Notice; **Home client bundle** |
| `components/layout/announcer.tsx` | role=alert/status without Notice; **Home client bundle** |
| `components/layout/bid-header-account.tsx` | white/black utility; role=alert/status without Notice; **Home client bundle** |
| `components/layout/footer-socials.tsx` | brand scale `text-brand-800`; Home route (server) |
| `components/layout/lax-logo.tsx` | text-[11/10*/9*px]; brand scale `text-brand-900`; Home route (server) |
| `components/layout/palette/palette-item-badge.tsx` | older `count-pill`, `live-badge`; **Home client bundle** |
| `components/lot-card/lot-card-action.tsx` | buttonVariants(); **Home client bundle** |
| `components/lot-card/lot-card.tsx` | brand scale `text-brand-900` `text-brand-500`; **Home client bundle** |
| `components/marketing/auth-required-toast.tsx` | hand-written button classes; **Home client bundle** |
| `components/marketing/kbd-hint.tsx` | brand scale `border-brand-300/80` `text-brand-900`; **Home client bundle** |
| `components/marketing/lot-quick-look/lot-quick-look-dialog.lazy.tsx` | spinner / 'Loading…' text ×3; **Home client bundle** |
| `components/marketing/lot-quick-look/lot-quick-look-dialog.tsx` | older `bottom-sheet`; **Home client bundle** |
| `components/marketing/lot-quick-look/lot-quick-look-enrichment.ts` | local money/number formatting ×2; **Home client bundle** |
| `components/marketing/lot-quick-look/quick-look-dialog-sections.tsx` | hand-rolled pill; **Home client bundle** |
| `components/marketing/marketing-section.tsx` | text-[32px]; Home route (server) |
| `components/marketing/nav-label.tsx` | brand scale `text-brand-900`; **Home client bundle** |
| `components/sections/home/sections/home-also-live-row.tsx` | buttonVariants(); Home route (server) |
| `components/sections/home/sections/home-selling-band.tsx` | buttonVariants() ×2; Home route (server) |
| `components/sections/home/skeletons/home-skeleton.tsx` | older `skeleton`; Home route (server) |
| `components/sections/results/results-sale-row.tsx` | buttonVariants(); Home route (server) |
| `components/ui/status-chip.tsx` | older `dot-status-pill`; **Home client bundle** |
| `lib/hang/hang-money.ts` | local money/number formatting ×2; **Home client bundle** |
| `lib/money/currency.ts` | local money/number formatting ×3; **Home client bundle** |
| `lib/presenters/status/resolver.ts` | older `dot-status-pill`; **Home client bundle** |
| `lib/ui/format.ts` | local money/number formatting ×11; **Home client bundle** |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `dropdown-menu` → Menu (lax); `count-pill` → Count; `live-badge` → StatusBadge (live tone); `bottom-sheet` → Drawer (side="bottom"); `skeleton` → Skeleton / PageSkeleton; `dot-status-pill` → StatusBadge (dot shape)

Risk: **High.** Every file is on the Home route; the client files ship in Home's start-up JS (baseline `apps/web /(marketing)/(home)/page` in `scripts/route-js-baseline.json`: 399.7 KB gzip, target 300 KB, tolerance 1 KB). Swaps must be byte-neutral or smaller: prefer server-side class/markup swaps, import kit pieces by their own subpath (`@auction/ui/lax/status-badge`, not the barrel), never add `"use client"`, and keep `lot-quick-look-dialog.lazy.tsx` lazy. `lib/ui/format.ts` and `lib/money/currency.ts` are imported far beyond Home — turn them into thin re-exports of `@auction/ui/lib/money` with identical output (snapshot-test every caller format). `lib/presenters/status/resolver.ts` feeds every status chip — keep its return shape.

Screenshots: Home `/` (signed out and signed in), header account menu open, ⌘K palette open with results, lot quick look open from a Home lot card, Home loading state (throttled) — each at 1440 and 375, light and dark. Attach `pnpm route-js` size report before/after.

Parallel: Runs alone in its merge window (Home bundle measurement must not mix with other PRs). Independent of every other file list.

### A2. lax bid sale, lot and bidding pages on the lax kit

**31 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/gallery/parts/filmstrip.tsx` | white/black utility |
| `components/gallery/parts/gallery-hero.tsx` | white/black utility; older `tooltip` |
| `components/gallery/parts/thumb-pile-3-plus-n.tsx` | white/black utility ×5 |
| `components/gallery/parts/view-all-sheet.tsx` | older `bottom-sheet` |
| `components/lot-page/bid/bid-dialog.lazy.tsx` | role=alert/status without Notice |
| `components/lot-page/lot-connection-notice.tsx` | spinner / 'Loading…' text ×3 |
| `components/lot-page/lot-media/swipe-view.tsx` | white/black utility ×2 |
| `components/lot-page/lot-room-strip.tsx` | role=alert/status without Notice |
| `components/lot-timer/lot-timer-pill.tsx` | brand scale `text-brand-100` `text-brand-100/85`; hex/rgb ×2; older `live-dot` |
| `components/lot-timer/pill-surface.ts` | brand scale `bg-brand-900/85` `bg-brand-900/70`; white/black utility ×6 |
| `components/marketing/deferred-live-iframe.tsx` | white/black utility ×7 |
| `components/marketing/marketing-countdown-panel.tsx` | older `live-dot` |
| `components/marketing/sale-card-editorial.tsx` | white/black utility ×4 |
| `components/marketing/sale-mobile-summary-bar.tsx` | older `live-dot` |
| `components/marketing/sale-stream-preview.tsx` | white/black utility |
| `components/marketing/sale-telephone-booking-panel.lazy.tsx` | role=alert/status without Notice |
| `components/sections/artwork/artwork-watch-toggle.tsx` | hand-written button classes ×2; brand scale `border-brand-200` `text-brand-800`; spinner / 'Loading…' text ×9 |
| `components/sections/artwork/online/user-bids-history.tsx` | text-[13px] |
| `components/sections/artwork/redesign/condition-report-request-form.tsx` | 2+ field form without error summary (2 fields) |
| `components/sections/artwork/redesign/lot-more-from-rail.tsx` | brand scale `bg-brand-900` |
| `components/sections/saleroom/day-gallery/day-gallery-overflow-tile.tsx` | white/black utility ×3 |
| `components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.tsx` | older `bottom-sheet` |
| `components/sections/saleroom/day-gallery/day-media-thumbnail.tsx` | white/black utility ×2 |
| `components/sections/saleroom/saleroom-catalogue-preparing.tsx` | role=alert/status without Notice |
| `components/sections/saleroom/saleroom-lot-card.tsx` | brand scale `text-brand-900` `text-brand-500` |
| `components/sections/sales/card/sale-card-media.tsx` | white/black utility |
| `components/sections/sales/featured-auction-card.tsx` | white/black utility |
| `components/sections/sales/sales-calendar-grid-card.tsx` | white/black utility |
| `components/sections/sales/sales-calendar-month-grid.tsx` | older `live-dot` |
| `components/sections/sales/sales-filter-chips.tsx` | older `dropdown-menu` |
| `lib/saleroom/open-lots-label.ts` | local money/number formatting |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `ErrorSummary` + `useFormErrors` (`@auction/ui/lax`; one-field forms keep the inline error only)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `tooltip` → Tooltip (lax); `bottom-sheet` → Drawer (side="bottom"); `live-dot` → live-dot.css (lax); `dropdown-menu` → Menu (lax)

Risk: **High.** Live bidding surfaces: lot timer pill, bid dialog, connection notice, room strip and telephone booking. Keep live-region semantics when swapping `role=status/alert` for `NoticeLive` (one announcement per change); keep timer colour states legible over pictures (on-media tokens, check contrast); spinner → `Button` busy state must not double-submit bids.

Screenshots: `/sales` (calendar grid and list), a sale page `/sales/<slug>/<id>`, a live saleroom sale, a lot page `/lot/<slug>/<id>` (timed, live, sold), bid dialog open, telephone booking panel, gallery view-all sheet — 1440 and 375, light and dark.

Parallel: Parallel with A3–A11 and B1–B3. After A1 if both change status-pill colours, so Home and lot cards match.

### A3. Status badges: older dot/live/type pills and Badge → StatusBadge

**8 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `app/(client)/bids/telephone/telephone-bid-detail-content.tsx` | older `badge` |
| `components/marketing/lot-status-badge.tsx` | older `live-badge` |
| `components/organisation-home/home-upcoming-sales.tsx` | older `live-badge` |
| `lib/presenters/delivery-mode/delivery-mode-registry.ts` | older `delivery-mode-pill` |
| `lib/presenters/lot-auction-type/lot-auction-type-registry.ts` | older `lot-auction-type-pill` |
| `lib/presenters/status/dot-status-presenters.ts` | older `dot-status-pill` |
| `lib/presenters/status/lot-dot-status.ts` | older `dot-status-pill` |
| `lib/telephone/telephone-participation-gate.tsx` | older `badge` |

Kit to adopt:

- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- older imports: `badge` → StatusBadge / Count; `live-badge` → StatusBadge (live tone); `delivery-mode-pill` → StatusBadge; `lot-auction-type-pill` → StatusBadge; `dot-status-pill` → StatusBadge (dot shape)

Risk: **Medium.** Presenters change the badge every sale and lot card renders; keep tone→status mapping identical (`defineStatusMap`) and unit-test each presenter. Removing the last `dot-status-pill` users outside Home and admin lets the older module go once A1 and B3 merge.

Screenshots: Sale card statuses (upcoming, live, closed), lot card statuses (open, sold, passed, withdrawn), `/bids/telephone/<id>`, organisation home upcoming sales — 1440 and 375, light and dark.

Parallel: Parallel with all except A1's `resolver.ts` follow-up (land after A1 so the shared status map is settled).

### A4. lax bid public loading screens on PageSkeleton

**22 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `app/(marketing)/about/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/alerts/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/artist/[slug]/[id]/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/artists/loading.tsx` | older `skeleton`; loading.tsx: older Skeleton |
| `app/(marketing)/buy/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/contact/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/cookies/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/departments/[slug]/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/faq/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/legal/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/press/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/privacy/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/results/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/sales/(index)/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/sales/[slug]/[id]/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/search/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/sell/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(marketing)/shipping/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/terms/loading.tsx` | loading.tsx: older Skeleton |
| `app/(marketing)/unsubscribe/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `components/marketing/info/info-page-loading-shell.tsx` | older `skeleton` |
| `components/marketing/policy-hub-loading-shell.tsx` | older `skeleton` |

Kit to adopt:

- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- older imports: `skeleton` → Skeleton / PageSkeleton

Risk: **Low–medium.** Server-only `loading.tsx` files: no client JS change, but layout shift on route change is user-visible. Match each page's real shape with a `PageSkeleton` variant (`grid`, `detail`, `split`) or `children`; keep `readSkeletonView` list/grid preference on `/sales`.

Screenshots: Throttled navigation to each route's loading state: `/about`, `/alerts`, `/artist/<slug>/<id>`, `/artists`, `/buy`, `/contact`, `/cookies`, `/departments/<slug>`, `/faq`, `/legal`, `/press`, `/privacy`, `/results`, `/sales`, `/sales/<slug>/<id>`, `/search`, `/sell`, `/shipping`, `/terms`, `/unsubscribe` — 1440 and 375, light and dark (a contact sheet per viewport/theme is enough).

Parallel: Parallel with all.

### A5. lax bid marketing pages: sell, search, press and newsletter on the lax kit

**16 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/auth/unsubscribe-form.tsx` | role=alert/status without Notice |
| `components/illustrations/press-type-placeholders.tsx` | text-[10*px]; brand scale `text-brand-200` `text-brand-400` |
| `components/marketing/department/department-sell-band.tsx` | buttonVariants() |
| `components/marketing/marketing-mobile-back-link.tsx` | white/black utility ×3 |
| `components/marketing/marketing-page-hero.tsx` | brand scale `bg-brand-900`; white/black utility ×3 |
| `components/marketing/search-filter-form.tsx` | 2+ field form without error summary (2 fields) |
| `components/marketing/search-sort-sheet-group.tsx` | older `label`, `radio-group` |
| `components/marketing/sell/sell-closing-cta.tsx` | buttonVariants() ×2 |
| `components/marketing/sell/sell-cover-title.tsx` | buttonVariants() ×2 |
| `components/marketing/sell/sell-people.tsx` | buttonVariants() |
| `components/marketing/welcome-back-toast.tsx` | hand-written button classes |
| `components/sections/archive/archive-filter-sheet-body.tsx` | older `label`, `radio-group` |
| `components/sections/home/newsletter-signup-form.tsx` | 2+ field form without error summary (2 fields) |
| `components/sections/press/press-coverage-card-actions.tsx` | older `tooltip` |
| `components/sections/press/press-filter-form.tsx` | 2+ field form without error summary (6 fields) |
| `lib/marketing/artwork/build-artwork-accordion-blocks.tsx` | local money/number formatting |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `ErrorSummary` + `useFormErrors` (`@auction/ui/lax`; one-field forms keep the inline error only)
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `label` → Field; `radio-group` → RadioGroup / Radio; `tooltip` → Tooltip (lax)

Risk: **Medium.** Public forms gain `ErrorSummary` (2+ fields) — check focus moves to the summary on submit and one-field newsletter keeps inline only. `buttonVariants()` on sell CTAs → `ButtonLink` (same size/variant).

Screenshots: `/sell` (cover, people, closing CTA), `/departments/<slug>` sell band, `/search` with filters and sort sheet, `/press` filters, `/results` archive filter sheet, newsletter sign-up with an error, `/unsubscribe` with an error — 1440 and 375, light and dark.

Parallel: Parallel with all.

### A6. Sign-in, set-password and onboarding on the lax kit

**22 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `app/(task)/onboarding/identity/loading.tsx` | loading.tsx: older Skeleton |
| `app/(task)/onboarding/interests/loading.tsx` | loading.tsx: older Skeleton |
| `app/(task)/onboarding/organisation/org-onboarding-shell.tsx` | spinner / 'Loading…' text |
| `app/(task)/onboarding/organisation/step/connect/org-connect-step-client.tsx` | role=alert/status without Notice |
| `app/(task)/onboarding/organisation/step/details/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(task)/onboarding/organisation/step/documents/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(task)/onboarding/organisation/step/documents/org-documents-step-client.tsx` | older `file-upload-trigger`, `input`, `label`; role=alert/status without Notice |
| `app/(task)/onboarding/organisation/step/identity/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(task)/onboarding/organisation/step/identity/org-identity-step-client.tsx` | role=alert/status without Notice |
| `app/(task)/onboarding/organisation/step/type/loading.tsx` | loading.tsx: hand-rolled pulse divs |
| `app/(task)/onboarding/organisation/step/type/org-type-step-client.tsx` | older `label`, `radio-group` |
| `app/(task)/onboarding/recommendations/loading.tsx` | loading.tsx: older Skeleton |
| `components/auth/activate-set-password-form.tsx` | spinner / 'Loading…' text |
| `components/auth/hosted-login-error-panel.tsx` | hand-written button classes ×2 |
| `components/auth/primitives/checkbox-field.tsx` | older `label` |
| `components/auth/primitives/password-field.tsx` | older `password-input` |
| `components/invitations/accept-staff-invitation-button.tsx` | older `alert` |
| `components/onboarding/buyer-interests-form.tsx` | white/black utility ×2; older `checkbox`; role=alert/status without Notice |
| `components/onboarding/buyer-onboarding-loading-skeleton.tsx` | older `skeleton` |
| `components/onboarding/buyer-onboarding-shell.tsx` | text-[26*/34*/17*px] |
| `components/onboarding/org-onboarding-sidebar.tsx` | text-[11px] |
| `components/onboarding/recommendation-watchlist-button.tsx` | spinner / 'Loading…' text ×3 |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `file-upload-trigger` → FilePickerButton; `input` → Field + TextInput; `label` → Field; `radio-group` → RadioGroup / Radio; `password-input` → PasswordInput (lax); `alert` → Notice; `checkbox` → Checkbox (lax); `skeleton` → Skeleton / PageSkeleton

Risk: **Medium–high.** Conversion funnel. Keep form field names, autocomplete and error copy; `password-field` → lax `PasswordInput` must keep the show/hide control and `autocomplete="new-password"`. Onboarding loading screens move to `PageSkeleton`.

Screenshots: Set-password, hosted login error, onboarding identity, interests, recommendations, organisation steps (type, details, identity, documents, connect) incl. one error state each — 1440 and 375, light and dark.

Parallel: Parallel with all.

### A7. Step-up dialogs: lax Button and Dialog (security review)

**3 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/auth/step-up/setup-password-prompt-dialog.tsx` | older `button` |
| `components/auth/step-up/step-up-dialog-shell.tsx` | older `dialog` |
| `components/auth/step-up/step-up-dialog.tsx` | older `button` |

Kit to adopt:

- older imports: `button` → Button / ButtonLink; `dialog` → Dialog

Risk: **High (security).** Allowlisted in `scripts/bid-public-kit-allowlist.json` as security-sensitive. Behaviour must be identical (focus trap, Escape, re-auth submit). Remove both allowlist entries in this PR — the check fails if they stay once unused.

Screenshots: Step-up dialog and set-password prompt dialog open, with an error — 1440 and 375, light and dark.

Parallel: Parallel with all; needs a security reviewer.

### A8. lax bid account: bids, purchases, watching, collection and settings on the lax kit

**35 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `app/(client)/bids/(list)/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/bids/telephone/limit-increase-form.tsx` | 2+ field form without error summary (2 fields) |
| `app/(client)/collection/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/home/loading.tsx` | loading.tsx: hand-built from lax Skeleton |
| `app/(client)/notifications/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/organisations/invitations/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/organisations/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/purchases/(list)/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/purchases/collect/loading.tsx` | loading.tsx: hand-built from lax Skeleton |
| `app/(client)/purchases/pay/loading.tsx` | loading.tsx: hand-built from lax Skeleton |
| `app/(client)/selling/consignments/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/selling/payouts/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/settings/loading.tsx` | loading.tsx: older Skeleton |
| `app/(client)/verify-identity/verify-identity-client.tsx` | buttonVariants() |
| `app/(client)/watching/loading.tsx` | loading.tsx: older Skeleton |
| `components/collect/collect-time-picker.tsx` | role=alert/status without Notice |
| `components/dashboard/auction-interests-settings-form.tsx` | white/black utility ×2; spinner / 'Loading…' text ×3; older `checkbox` |
| `components/dashboard/bid-history-drawer.tsx` | older `drawer-detail`, `skeleton`; role=alert/status without Notice |
| `components/dashboard/compliance/sof-progress-stepper.tsx` | text-[10*px] |
| `components/dashboard/kyc-verification-banner.tsx` | local money/number formatting ×2 |
| `components/dashboard/overview/compliance-status-strip.tsx` | hand-written button classes |
| `components/dashboard/primitives/account-list-skeleton.tsx` | older `skeleton` |
| `components/dashboard/primitives/account-load-error.tsx` | spinner / 'Loading…' text; role=alert/status without Notice |
| `components/dashboard/primitives/dashboard-skeleton.tsx` | older `page-skeleton` |
| `components/dashboard/primitives/kpi-row.tsx` | older `kpi-tile`, `stat-strip` |
| `components/dashboard/watchlist/artist-alert-dialog.tsx` | 2+ field form without error summary (6 fields) |
| `components/flash/client-flash-notice.tsx` | role=alert/status without Notice |
| `lib/buying/account-buying-figures.ts` | local money/number formatting |
| `lib/dashboard/kpi-slot-conventions.ts` | older `kpi-tile` |
| `lib/data/view-models/client-commerce-tab.vm.ts` | local money/number formatting ×2 |
| `lib/data/view-models/dashboard-portfolio.vm.ts` | local money/number formatting |
| `lib/data/view-models/people-overview.vm.ts` | local money/number formatting ×2 |
| `lib/forms/error-copy.ts` | local money/number formatting |
| `lib/forms/schemas/admin-lot-defaults.ts` | local money/number formatting |
| `lib/purchases/purchase-invoice-card.vm.ts` | local money/number formatting ×2 |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `ErrorSummary` + `useFormErrors` (`@auction/ui/lax`; one-field forms keep the inline error only)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `checkbox` → Checkbox (lax); `drawer-detail` → Drawer / DrawerPanel; `skeleton` → Skeleton / PageSkeleton; `page-skeleton` → PageSkeleton (lax); `kpi-tile` → MetricCell; `stat-strip` → MetricStrip (staff kit) / MetricCell

Risk: **Medium.** Signed-in money figures move to kit formatters — compare every figure before/after in a fixture snapshot. Account loading screens move to `PageSkeleton`; `AccountPageLoading` keeps the known title.

Screenshots: `/home`, `/bids`, `/bids/telephone/<id>` limit increase form with errors, `/purchases`, `/purchases/pay`, `/purchases/collect` (time picker), `/watching` artist alert dialog, `/collection`, `/notifications`, `/settings` (interests form), `/verify-identity`, each route's loading state — 1440 and 375, light and dark.

Parallel: Parallel with all.

### A9. lax bid account: selling, submissions, exports and buyer agents on the lax kit

**15 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/dashboard/seller/consignment-agreement-panel.tsx` | older `label` |
| `components/dashboard/seller/consignment-messages/consignment-message-composer.tsx` | role=alert/status without Notice |
| `components/dashboard/seller/unsold-lot-choice-panel.tsx` | 2+ field form without error summary (2 fields) |
| `components/dashboard/submission-wizard/steps/photos-step.tsx` | hand-rolled pill |
| `components/dashboard/submission-wizard/wizard-header-actions.tsx` | older `bottom-sheet` |
| `components/exports/export-button.tsx` | spinner / 'Loading…' text ×3; older `dropdown-menu`, `tooltip` |
| `components/exports/export-confirm-sheet.tsx` | local money/number formatting; older `sheet` |
| `components/exports/export-job-row.tsx` | local money/number formatting ×2; older `progress` |
| `components/exports/export-manager-sheet.tsx` | older `sheet` |
| `components/legal-entity/buyer-agents/revoke-authorisation-dialog.tsx` | 2+ field form without error summary (2 fields) |
| `components/legal-entity/members/member-row.tsx` | role=alert/status without Notice |
| `components/legal-entity/members/pending-invitations.tsx` | role=alert/status without Notice |
| `lib/buyer-agents/authorisation-draft.ts` | local money/number formatting |
| `lib/buyer-agents/authorisation-presenter.ts` | local money/number formatting ×2 |
| `lib/seller/consignment-message-composer.ts` | local money/number formatting |

Kit to adopt:

- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `ErrorSummary` + `useFormErrors` (`@auction/ui/lax`; one-field forms keep the inline error only)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- older imports: `label` → Field; `bottom-sheet` → Drawer (side="bottom"); `dropdown-menu` → Menu (lax); `tooltip` → Tooltip (lax); `sheet` → Drawer; `progress` → ProgressBar

Risk: **Medium.** Submission wizard photos step and exports sheets (older Sheet → Drawer) — keep upload progress and focus return.

Screenshots: `/selling/consignments` with agreement panel, consignment messages composer with an error, unsold lot choice, submission wizard photos step, exports button/manager/confirm sheet, legal entity members and buyer agent revoke dialog — 1440 and 375, light and dark.

Parallel: Parallel with all.

### A10. Organisations, workspace shell and account switcher on the lax kit

**23 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/layout/account-switcher/account-switcher.tsx` | spinner / 'Loading…' text ×3 |
| `components/layout/account-switcher/accounts-unavailable.tsx` | spinner / 'Loading…' text ×3 |
| `components/layout/account-switcher/no-access.tsx` | older `access-denied-state` |
| `components/layout/account-switcher/switch-account-action.tsx` | spinner / 'Loading…' text ×3 |
| `components/layout/account-switcher/switch-confirmation.tsx` | spinner / 'Loading…' text ×3 |
| `components/layout/mobile-shell-title.tsx` | text-[10*px] |
| `components/layout/staff-sidebar-pinned-recents.tsx` | text-[10*/12px] |
| `components/layout/tweaks-popover.tsx` | older `radio-group` |
| `components/organisation-home/welcome-card.tsx` | role=alert/status without Notice |
| `components/organisation-team/access-requests-panel.tsx` | role=alert/status without Notice |
| `components/organisation-team/activity-view.tsx` | role=alert/status without Notice |
| `components/organisation-team/organisation-limit-dialog.tsx` | local money/number formatting |
| `components/organisation-team/workspace-tab-no-access.tsx` | older `access-denied-state` |
| `components/organisations/invitation-link-state.tsx` | spinner / 'Loading…' text ×3; older `alert` |
| `components/organisations/organisation-document-upload.tsx` | older `file-upload-trigger`; role=alert/status without Notice |
| `components/organisations/organisation-tab-no-access.tsx` | older `access-denied-state` |
| `components/organisations/workspace-page-no-access.tsx` | older `access-denied-state` |
| `components/shell/client-website-frame.tsx` | older `tooltip` |
| `components/workspace/workspace-shell.tsx` | older `tooltip` |
| `components/workspace/workspace-tab-bar.tsx` | hand-rolled pill |
| `lib/layout/nav-badge-classes.ts` | white/black utility ×2 |
| `lib/layout/sidebar-nav-classes.ts` | text-[13/10*px] |
| `lib/organisation-home/organisation-dashboard-view.ts` | local money/number formatting ×2 |

Kit to adopt:

- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `access-denied-state` → RouteErrorState / AccessDeniedState (staff kit); `radio-group` → RadioGroup / Radio; `alert` → Notice; `file-upload-trigger` → FilePickerButton; `tooltip` → Tooltip (lax)

Risk: **Medium.** Account switcher and workspace shell render on every signed-in page; spinners → kit busy states, `role=alert` → `Notice`. Sidebar `text-[10px]` labels need a scale decision (10 px is below the 11 px floor).

Screenshots: Account switcher (list, switching, unavailable, no access), organisation home welcome card, team access requests and activity, organisation documents upload, invitation link states, no-access pages, workspace tab bar, mobile shell title — 1440 and 375, light and dark.

Parallel: Parallel with all.

### A11. Shared forms, uploads, connect and charts on the lax kit

**18 files** · area: lax bid public

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/charts/chart-renderer.tsx` | hex/rgb ×3; local money/number formatting ×2 |
| `components/connect/connect-error-boundary.tsx` | role=alert/status without Notice |
| `components/connect/connect-inline-alert.tsx` | older `alert` |
| `components/connect/connect-preparing-panel.tsx` | spinner / 'Loading…' text ×3 |
| `components/connect/connect-workspace.tsx` | older `alert` |
| `components/forms/catalog-media/catalog-media-card.tsx` | hand-rolled pill ×2; text-[10*px] |
| `components/forms/catalog-media/catalog-media-dropzone.tsx` | older `file-upload-trigger` |
| `components/forms/catalog-media/catalog-media-inspector.tsx` | older `sheet` |
| `components/forms/catalog-media/catalog-single-image-field.tsx` | older `file-upload-trigger` |
| `components/forms/category-picker.tsx` | older `bottom-sheet` |
| `components/forms/document-upload-field.tsx` | hand-rolled pill; older `file-upload-trigger` |
| `components/forms/sortable-image-card.tsx` | hand-rolled pill; text-[10*px] |
| `components/pwa/ios-install-sheet.tsx` | older `sheet` |
| `components/ui/filter-checkbox-group.tsx` | older `checkbox`, `label` |
| `components/ui/input.tsx` | older `input` |
| `components/ui/rhf-select.tsx` | older `select` |
| `components/ui/share-actions.tsx` | older `tooltip` |
| `lib/connect/use-connect-appearance.ts` | hex/rgb ×7 |

Kit to adopt:

- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- lax colour tokens (`--color-lax-*`, on-media tokens for text over pictures)
- older imports: `alert` → Notice; `file-upload-trigger` → FilePickerButton; `sheet` → Drawer; `bottom-sheet` → Drawer (side="bottom"); `checkbox` → Checkbox (lax); `label` → Field; `input` → Field + TextInput; `select` → SelectMenu / NativeSelect; `tooltip` → Tooltip (lax)

Risk: **Medium.** Shared building blocks (`components/ui/input.tsx`, `rhf-select.tsx`, catalogue media cards, document upload) are used by admin too — run admin and client form tests. Connect appearance (`lib/connect/use-connect-appearance.ts`) passes colours to the Stripe Connect iframe, which needs literal values: read them from tokens at runtime instead of hard-coding.

Screenshots: Catalogue media dropzone/inspector/card, sortable image card, document upload field, category picker, Stripe Connect workspace (preparing, error, inline alert), a chart, iOS install sheet, share actions — 1440 and 375, light and dark.

Parallel: Parallel with all.

### B1. Bid admin saleroom display and clerk on the staff kit

**11 files** · area: Bid admin

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `features/saleroom/components/display/saleroom-display-bid-feed.tsx` | palette `bg-neutral-900/60` `text-emerald-200/80`; white/black utility ×7 |
| `features/saleroom/components/display/saleroom-display-board.tsx` | palette `bg-neutral-950` `text-amber-300` `bg-neutral-900` …; white/black utility ×22; spinner / 'Loading…' text |
| `features/saleroom/components/display/saleroom-display-clock.tsx` | white/black utility ×2 |
| `features/saleroom/components/display/saleroom-display-next-lot.tsx` | text-[10*px]; palette `bg-neutral-900/70` `bg-neutral-900/50` `bg-neutral-800`; white/black utility ×9 |
| `features/saleroom/components/display/saleroom-display-pairing.tsx` | palette `bg-neutral-950` `text-red-300`; white/black utility ×7 |
| `features/saleroom/components/display/saleroom-display-shell.tsx` | palette `bg-neutral-950`; white/black utility |
| `features/saleroom/components/display/saleroom-display-standby.tsx` | palette `bg-neutral-900/70`; white/black utility ×7 |
| `features/saleroom/hooks/use-clerk-bid-entry.ts` | local money/number formatting |
| `features/saleroom/lib/bid-entry.ts` | local money/number formatting |
| `features/saleroom/lib/display-bid-ticks.ts` | local money/number formatting |
| `features/saleroom/lib/display-session-status-presentation.ts` | palette `bg-emerald-500/20` `text-emerald-100` `border-emerald-400/40` …; white/black utility ×7 |

Kit to adopt:

- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- staff / lax colour tokens (`--color-staff-*`, `--color-lax-*`)

Risk: **High (live sale).** The projector display (`/display/<saleId>`) is deliberately dark and large; move its palette/white/black classes to display tokens without changing contrast or sizes, and keep it readable at distance. Clerk bid-entry money formatting must stay identical to the increments table.

Screenshots: `/display/<saleId>` board, next lot, bid feed, pairing, standby, clock (1920 and 1440; dark is the display's only theme — also confirm light setting does not leak), clerk bid entry `/admin/saleroom/<saleId>` at 1440 and 375, light and dark.

Parallel: Parallel with all.

### B2. Bid admin dialogs and forms: error summaries, buttons, notices and formatters on the staff kit

**35 files** · area: Bid admin

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `components/admin/admin-client-create-artist-profile-dialog.tsx` | 2+ field form without error summary (3 fields) |
| `components/admin/admin-form-wizard/wizard-draft-save-indicator.tsx` | spinner / 'Loading…' text ×3 |
| `components/admin/artists/artists-staff-list.tsx` | local money/number formatting |
| `components/admin/atg/atg-sale-link-section.tsx` | role=alert/status without Notice; 2+ field form without error summary (2 fields) |
| `components/admin/atg/atg-saleroom-link-section.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/catalog/catalog-kpi-period-toggle.tsx` | hand-written button classes |
| `components/admin/catalog/catalog-list-mobile-summary.tsx` | text-[10*px] |
| `components/admin/categories/categories-staff-list.tsx` | local money/number formatting |
| `components/admin/change-paddle-dialog.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/collections/overdue/waive-storage-dialog.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/compliance/aml-staff-list.tsx` | local money/number formatting |
| `components/admin/consignment-inbox/saved-reply-dialog.tsx` | 2+ field form without error summary (4 fields) |
| `components/admin/event-rsvps/check-in-scan-tab.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/expected-guests/use-expected-guest-actions.tsx` | 2+ field form without error summary (3 fields) |
| `components/admin/forms/staff-form-fields.tsx` | local money/number formatting |
| `components/admin/impersonation-banner.tsx` | hand-written button classes; role=alert/status without Notice |
| `components/admin/kit/sheet-artist-menu.tsx` | hex/rgb ×6 |
| `components/admin/legal-entities/buyer-agents/authorise-buyer-agent-dialog.tsx` | local money/number formatting; 2+ field form without error summary (6 fields) |
| `components/admin/personal-dashboard/overview-context-sections.tsx` | local money/number formatting |
| `components/admin/private-sales/deal-action-dialog.tsx` | 2+ field form without error summary (4 fields) |
| `components/admin/private-sales/remove-deal-artwork-dialog.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/purchase-problems/resolve-purchase-problem-dialog.tsx` | 2+ field form without error summary (2 fields) |
| `components/admin/qr-code/admin-qr-code-button.tsx` | white/black utility ×2; hex/rgb ×3 |
| `components/admin/qr-code/admin-sale-lot-qr-print-button.tsx` | hex/rgb ×2 |
| `components/admin/sale-cover/cover-previews.tsx` | white/black utility |
| `components/admin/sale-cover/cover-slot-panel.tsx` | local money/number formatting |
| `components/admin/sale-cover/focal-keep-editor.tsx` | white/black utility |
| `components/admin/sale-cover/zoom-stepper.tsx` | local money/number formatting ×3 |
| `components/admin/sale-detail/tabs/press-mention-form.tsx` | 2+ field form without error summary (10 fields) |
| `components/admin/sale-detail/tabs/use-telephone-booking-actions.tsx` | 2+ field form without error summary (3 fields) |
| `components/admin/sale-lots-tab/emergency-add-lot-dialog.tsx` | local money/number formatting |
| `components/admin/saleroom-hub-board/saleroom-hub-view.tsx` | local money/number formatting |
| `components/admin/sales/sales-staff-list.tsx` | local money/number formatting |
| `components/admin/settings/staff-two-factor-policy.tsx` | local money/number formatting |
| `components/admin/unlinked-originals/unlinked-originals-list.tsx` | local money/number formatting |

Kit to adopt:

- `ButtonLink`, `Button`, `TextLink` (`@auction/ui/lax`)
- `Notice` / `NoticeLive` (`@auction/ui/lax/notice-live`), `notify` (`@auction/ui/lax/notify`)
- `FormErrorSummary` + `Field` (`@auction/staff-ui`), the 2+ field rule from `formShowsSummary`
- `PageSkeleton` (`@auction/ui/lax/page-skeleton`), `Skeleton`, `Button` busy state
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- lax type scale `text-lax-2xs` … `text-lax-40` (11/12/13/14/16/18/20/24/28/32/40 px)
- staff / lax colour tokens (`--color-staff-*`, `--color-lax-*`)

Risk: **Medium.** 2+ field staff dialogs gain `FormErrorSummary`; QR print buttons need literal colours for the print window (keep, but read from tokens). Staff money/number formatting to kit formatters.

Screenshots: Each dialog with a validation error (create artist, ATG links, change paddle, waive storage, saved reply, authorise buyer agent, deal action/remove artwork, resolve purchase problem, press mention, emergency add lot), impersonation banner, catalogue KPI period toggle, QR print preview, sale cover editor — 1440 and 375, light and dark.

Parallel: Parallel with all.

### B3. Bid admin view models: kit money/number formatters and MetricCell/StatusBadge presenters

**29 files** · area: Bid admin

Files (all under `apps/web/src/`):

| File | Findings |
|---|---|
| `lib/admin/artists/artists-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/audit/audit-event-detail.ts` | local money/number formatting ×4 |
| `lib/admin/build-snapshot-kpi-tile.ts` | older `kpi-tile` |
| `lib/admin/build-trend-kpi-tile.ts` | older `kpi-tile` |
| `lib/admin/categories/categories-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/compliance/aml-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/compliance/sof-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/condition-reports/condition-reports-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/dashboard/dashboard-metrics.vm.ts` | local money/number formatting |
| `lib/admin/data-requests/data-requests.vm.ts` | local money/number formatting |
| `lib/admin/detail-board/types.ts` | older `kpi-tile` |
| `lib/admin/finance/accounting-queue.vm.ts` | local money/number formatting |
| `lib/admin/finance/disputes-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/finance/payments-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/finance/payouts-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/kpi-row-tile.types.ts` | older `kpi-tile` |
| `lib/admin/lots/lot-catalog-presenters.ts` | older `dot-status-pill` |
| `lib/admin/lots/lots-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/onboarding-issues-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/people/legal-entities-staff-list.vm.ts` | local money/number formatting ×2 |
| `lib/admin/private-sales/private-sales.vm.ts` | local money/number formatting |
| `lib/admin/sale-cover/cover-previews.ts` | local money/number formatting |
| `lib/admin/sales/sale-atg-card.vm.ts` | local money/number formatting |
| `lib/admin/sales/sale-state-line.ts` | local money/number formatting |
| `lib/admin/sales/sales-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/submissions/accept-proposal-form.ts` | local money/number formatting |
| `lib/admin/submissions/submission-header-badges.ts` | older `dot-status-pill` |
| `lib/admin/submissions/submissions-staff-list.vm.ts` | local money/number formatting |
| `lib/admin/venues/venues-staff-list.vm.ts` | local money/number formatting |

Kit to adopt:

- `StatusBadge` / `MappedStatusBadge` (`@auction/ui/lax/status-badge`), `Count`
- `formatMoney` / `formatMajorMoney` / `formatGbpWhole` / `formatEstimateRange` (`@auction/ui/lib/money`), `formatCount` (`@auction/ui/lax`), date formatters (`@auction/ui/lib/datetime`)
- older imports: `kpi-tile` → MetricCell; `dot-status-pill` → StatusBadge (dot shape)

Risk: **Low–medium.** Pure view-model changes; cover with unit tests on formatted strings. The two KPI-tile builders keep their output shape and only change the type source from the older `kpi-tile` to `MetricCell` props; the renderers are not in this list and keep working.

Screenshots: Staff lists that show money/counts: lots, sales, payments, payouts, disputes, AML/SOF, submissions, private sales, venues, categories, artists, dashboard metrics, audit event detail — 1440 and 375, light and dark.

Parallel: Parallel with all.

### C. Guardrails: a kit-adoption ratchet for every app

**Goal:** after this PR, none of the findings in §4 can be added anywhere, and every count can only go down.

Files:

| File | Change |
|---|---|
| `scripts/kit-adoption-rule.mjs` (new) | Pure detectors, shared by every app: `buttonVariants()` outside `packages/ui/src/lax`; hand-written button classes on `a`/`Link`/`button`; hand-rolled pills; older badge imports; `text-[NNpx]`; Tailwind palette, `brand-NNN`, `white`/`black`, raw hex/rgb; local money/number formatting; spinners and `Loading…` text; `loading.tsx` not reaching `PageSkeleton` (staff skeletons allowed in admin apps); older `@auction/ui/components/*` imports with a kit replacement; `role=alert/status` without `Notice`; 2+ field forms without an error summary. Exports `findingsFor(rel, text, app)`. |
| `scripts/kit-adoption-rule.test.mjs` (new) | One passing and one failing fixture per detector, plus the exemptions below. |
| `scripts/kit-adoption-baseline.json` (new) | Generated snapshot: per app, per file, per finding, a count — e.g. `"apps/web/src/components/lot-card/lot-card.tsx": {"brandScale": 2}`. Today's numbers come from this plan's scan. |
| `scripts/check-kit-adoption.mjs` (new) | Walks `apps/*/src` (web, art, account, shop, shop-admin today; new apps automatically). **Fails** when a file's count for a finding is higher than the baseline, or a file not in the baseline has any finding. Prints `kit adoption: ok (N findings left)`. `--write-baseline` lowers counts only (refuses to raise). While wave 1–2 PRs are open a lower-than-baseline count is a warning, so migration PRs never have to touch the baseline file (keeps the no-overlap rule); wave 3 flips that to an error ("lower the baseline"). |
| `scripts/check-ui-guardrails.mjs` | Call `check-kit-adoption` from here so CI's existing `pnpm lint:ui-guardrails` step runs it; promote `warnArbitraryScaleSource` (`scripts/design-cleanup-guardrail.mjs`) from warning to failure for files not in the baseline; extend `checkLegacyStatusBadgeSource` to `dot-status-pill`, `live-badge`, `lot-auction-type-pill`, `badge` for all apps (admin included, via the baseline). |
| `scripts/check-ui-guardrails.sh` | Add `kit-adoption-rule.test.mjs` to the `node --test` line. |
| `scripts/bid-public-kit-rule.mjs` | Extend `MODULE_PATHS` with `dialog`, `sheet`, `bottom-sheet`, `skeleton`, `radio-group`, `dot-status-pill`, `live-badge`, `lot-auction-type-pill`, `label`, `password-input`, `checkbox`, `select`, `tooltip`, `dropdown-menu`; widen `PUBLIC_PREFIXES` to `app/(client)/`, `app/(task)/`, `components/` (minus `components/admin/`) and `lib/` (minus `lib/admin/`) so the whole lax bid public surface is covered, not only marketing. |
| `scripts/bid-public-kit-rule.test.mjs` | Cases for each new module and prefix. |
| `scripts/bid-public-kit-allowlist.json` | **Not changed in C** (A7 owns its two step-up entries, which keeps the no-overlap rule). Current uses of the newly covered modules and folders are read from `kit-adoption-baseline.json` instead, so nothing fails on day one. |
| `scripts/check-bid-public-kit.mjs` | Accept a use when it is in the allowlist **or** in the kit-adoption baseline (new modules/folders only); print counts per older element so progress is visible in CI logs. |
| `apps/web/scripts/check-colour-utilities.mjs` | Add a second mode `--no-palette`: fail on Tailwind palette scales, `brand-NNN`, and `white`/`black` utilities that are not in the kit baseline (the existing "does the token exist" check stays). Move the token-existence check to run for `apps/art`, `apps/account`, `apps/shop`, `apps/shop-admin` too (each app loads its own `globals.css`). |
| `apps/web/scripts/check-colour-utilities.test.mjs` | Cases for the palette mode. |
| `package.json` | `lint:kit-adoption` script. |
| `.github/workflows/ci.yml` | Run `pnpm lint:kit-adoption` next to `pnpm lint:bid-public-kit`. |

Exemptions encoded in the rule (each with a comment): Open Graph image modules (`opengraph-image.tsx`,
`lib/brand/og-colors.ts`, need literal colours for `next/og`); fixtures; `lib/theme/audit-dark-mode.ts`;
print-window and Stripe Connect appearance colours read from tokens at runtime once A11/B2 land.

Risk: **Low** for users (scripts only). The risk is false positives blocking unrelated PRs: every
detector has fixtures, and the baseline means only *new* findings fail.

Screenshots: none (CI output before/after instead).

Parallel: lands first (Wave 0). Independent of every A/B/K file list.

## 8. Exempt files

| File | Why exempt |
|---|---|
| `apps/web/src/components/admin/sale-cover/sale-cover.fixtures.ts` | fixture data for previews and tests, not rendered UI |
| `apps/web/src/lib/admin/seller-proceeds/seller-proceeds.fixture.ts` | fixture data, not rendered UI |
| `apps/web/src/lib/brand/og-colors.ts` | Open Graph images render through next/og, which cannot read CSS tokens — hex is required |
| `apps/web/src/lib/theme/audit-dark-mode.ts` | dark-mode audit tool; the white/black classes are the strings it checks for |

Kit PRs attach real-page before/after shots on a `shots/` branch: see [real-page-shots.md](real-page-shots.md).
