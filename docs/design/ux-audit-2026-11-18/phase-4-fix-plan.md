# UX audit 2026-11-18, phase 4: fix plan

This plan turns the four code audits in this folder into fixes. The audits are
[identity and shell](identity-shell.md) (IDS), [type, colour, theming and motion](type-colour-motion.md) (TCM),
[components, states and words](components-states-words.md) (CSW) and [staff admins](staff-admins.md) (STF).
Together they list 265 rows: 41 broken, 167 inconsistent and 57 polish. This plan also adds four new findings
(NEW-1 to NEW-4).

It is a docs-only plan. It changes no product code. Each PR it proposes is small, has one aim and can ship on its own.

## How to read this plan

- Rows are grouped by the shared fix that closes them. Shared kits and tokens come first, in this order: the
  `@auction/staff-ui` kit, the shared client shell, type, colour and motion tokens, empty, loading and error states, then words
  and formats. Product-local groups follow.
- Every group gives: the rows it closes, one recommended fix and the reason for it, the affected apps, the visible-change risk
  and its PRs in order.
- Apps are named as Bid web (`apps/web` public site and client workspace), LAX Shop (`apps/shop`), lax.art (`apps/art`),
  LAX Account (`apps/account`), Bid admin (`apps/web` under `/admin`) and LAX Admin (`apps/shop-admin`). Hosted sign-in
  (`packages/auth/src/hosted-auth`) is named where it is affected.
- Visible-change risk is how much a person using the product will notice:
  - **None**: code only.
  - **Low**: one element on a few screens.
  - **Medium**: a pattern people see on many screens.
  - **High**: a family-wide look or a change to a flow.
- A row marked † needs a check on test before its PR can claim to close it. See [Verify on test](#verify-on-test).
- Some rows describe the same defect from two audits, for example IDS-31 and CSW-39. They sit in the same group and are
  closed by the same PR.

## Design rules every PR in this plan must follow

1. **Never restyle shared elements beyond scope.** A PR that touches a shared component changes only the property its rows
   name. Every product that renders that component is listed in the PR, with before and after screenshots at 375px and
   desktop, in light and dark.
2. **The lax.art logo never changes.** No PR here redraws, resizes or replaces the lax.art lockup, its ".ART" tag or its icon.
   Rows that would do so (IDS-19, IDS-29) have been reduced to fit this rule. See their groups.
3. **Lenis is untouched.** `packages/marketing-ui/src/motion/smooth-scroll/lenis-engine.ts` and its options stay as they
   are. The motion and reduced-motion PRs work around it.
4. **One accent per product.** Navy belongs to Bid only, in Bid web and Bid admin. Teal belongs to LAX Account, which
   includes the hosted sign-in, since that is LAX Account's own page. Shop's aubergine stays as Shop's recorded exception.
   Every other place uses ink and neutrals.
5. **Montserrat and Outfit only.** No other face. That includes monospace and Georgia.
6. Sentence case, UK English, dates through `@auction/datetime`, and the form-error rule (`docs/FORMS.md`) apply as written.

## Re-verification against current `origin/main`

The audit read `origin/main` at `9ab460e8` (18 Nov 2026). Since then, 22 commits have landed, up to `5af55edf` (#1575).
Almost all of them are Zoho, CRM, accounting and e2e work. Of all the files the audits cite, only one changed:
`apps/shop-admin/src/server/domain/zoho-register.vm.ts`, in #1565. The string STF-41 cites ("…in LAX Bid admin.") is still
at line 468. One UI file outside the audits changed as well: `apps/web/src/components/gallery/engine/gallery-lightbox.tsx`,
in #1558. That change led to NEW-1 to NEW-3.

**No audit row has been fixed by a later PR.**

### Broken rows (all 41 re-checked)

| ID | Still broken on `5af55edf`? | What was checked |
|---|---|---|
| IDS-1 | Yes | `apps/web/public/manifest.json:3-4` still reads "LAX London Auction House Ltd" and "LAX". |
| IDS-2 | Yes | `lax-logo.tsx:72` default `imageAlt` is still "`${SITE_SHORT_NAME}` London Auction House". |
| IDS-3 | Yes | `/legal` still says "…LAX Bid by London Art Exchange". `SITE_HOUSE_NAME` is still "London Art Exchange". |
| IDS-31 | Yes | There is still no `global-error.tsx` in `apps/account/src/app` or `apps/shop-admin/src/app`. |
| IDS-35 | Yes | There is still no maintenance page. The only match is legal text in `london-art-exchange/terms.ts`. |
| TCM-2 | Yes | `text-lot-orange` on `bg-lot-orange/10` is still in the lot ribbon and the compliance strip. |
| TCM-3 | Yes | `sale-format-icon.tsx` still uses `amber-600` and the undefined `brand-600`. `CompareDelta` positive is still orange/emerald. |
| TCM-27 † | Yes in code | `chart-renderer.tsx:51-54` still uses navy, `#d4daf0` and `#ba1a1a` as fixed values. |
| TCM-28 | Yes | `bg-lax-surface-2` and `text-staff-success` are still used and still undefined. |
| CSW-1 | Yes | `fieldSize.md`/`lg` and `NativeSelect` are still `text-lax-14`, with no step on phones. |
| CSW-2 | Yes | The shared `Textarea` is still `text-sm` at every width. |
| CSW-6 | Yes | The onboarding name inputs still have no `aria-invalid`/`aria-describedby`. Each error is still its own `role="alert"`. |
| CSW-7 | Yes | The org details `<form>` (line 188) still has no `noValidate`. |
| CSW-8 | Yes | The register-to-bid `<form>` still has no `noValidate`, and the field is `required`. |
| CSW-11 | Yes | "Request limit increase" is still a toast-only check on a non-form button. |
| CSW-12 | Yes | `Number.parseFloat` still parses the authorised maximum in both forms. |
| CSW-19 | Yes | The terms `Checkbox` still has no `aria-invalid` or `aria-describedby` linked to its `FieldError`. |
| CSW-27 | Yes | "Resume payment" is still a raw `<button>` with no busy state. |
| CSW-39 | Yes | Same file check as IDS-31. |
| CSW-40 † | Yes in code | Bid's global error shell still has Tailwind classes and no CSS import. Shop's still uses `shop-*` classes. |
| CSW-41 | Yes | `<main role="alert">` is still in `global-error-shell.tsx:18-21`. |
| CSW-43 † | Yes in code | `merchandise/error.tsx` is still a bare heading and paragraph. |
| CSW-44 † | Yes in code | `artists/[slug]/loading.tsx` still sits beside `page.tsx`. |
| CSW-57 | Yes | Collection export still returns raw JSON errors (`works_unavailable`, 502). |
| CSW-59 † | Yes in code | `sw.js` still has only `push`, `notificationclick` and `pushsubscriptionchange` listeners. |
| CSW-65 † | Yes in code | The public `AuctionToaster` (top-centre) still gets a bottom-only `mobileOffset`. The workspace `LaxToaster` still gets none. |
| CSW-85 † | Yes in code | `consent-bar.tsx:77` is still `grid grid-cols-3`. |
| CSW-87 † | Yes in code | The lax.art account header email `<p>` still has no `min-w-0`/`break-all`. |
| CSW-97 † | Yes in code | `formatDateTime` still uses `runtimeTimeZone()` with no zone label. |
| CSW-102 | Yes | The slider still renders `500£ - 5,000£`. |
| STF-1 | Yes | `handleStaffStepUp` still toasts and then redirects after a delay. It still has 43 importing files. |
| STF-5 | Yes | The LAX shell still passes no `search`. |
| STF-9 † | Yes in code | The LAX `(staff)/layout.tsx` still throws "Admin session unavailable". There is no `app/error.tsx` or `app/global-error.tsx`. |
| STF-27 † | Yes in code | `accounting-queue-list.tsx` still passes no `activeFilters` or `onClearFilters`. |
| STF-33 † | Yes in code | The impersonation banner is still `fixed inset-x-0 top-0`, outside the shell. |
| STF-53 † | Yes in code | `doc.requestedType` is still shown, and still used as the alt fallback. |
| STF-59 | Yes | The LAX `StaffFormDialog` fork still passes `onOpenChange` straight through. It has 16 importers. |
| STF-63 | Yes | `notify.success` still forwards only `duration`, `description` and `id`. |
| STF-65 | Yes | The LAX framing step button still renders no mutation error. "Send to production" still toasts a generic failure. |
| STF-68 | Yes | `notifyAdminFormValidation` still raises a toast. |
| STF-70 † | **In part** | The artwork editor already swaps Details for read-only values (`ReadOnlyDetails`, line 930) and wraps pricing in `StaffReadOnly`. It still has no `ViewOnlyBadge`. The merchandise editor's one-off Notice still stands. The row is moved to the verify list to confirm what view-only staff see in the other sections. |

### Inconsistent rows (sample of 30, all still present)

These were checked against current code, and all still stand: IDS-5, IDS-8, IDS-10, IDS-12, IDS-15, IDS-20, TCM-1, TCM-4,
TCM-7, TCM-14, TCM-24, CSW-3, CSW-15, CSW-23, CSW-45, CSW-53, CSW-58, CSW-63, CSW-68, CSW-95, CSW-109, CSW-112, STF-14,
STF-21, STF-36, STF-40, STF-41, STF-44, STF-49 and STF-51.

## New findings (added in phase 4)

These come from the lot gallery viewer, after #1558 ("Lot gallery: loading placeholder fills the viewer while the image
loads"). They are code findings, so they still need the browser check listed under [Verify on test](#verify-on-test).

| ID | Product(s) | Area | Severity | What the user sees | Evidence | Fix group |
|---|---|---|---|---|---|---|
| NEW-1 | Bid web (lot gallery viewer, lot quick look); the same label shows on every labelled placeholder in every product | Type: placeholder label face | inconsistent | While a lot image loads in the full-screen viewer, its "Lot artwork" label is set in a monospace face. The family uses only Montserrat and Outfit. | `packages/ui/src/components/ui/media-placeholder.tsx:114` (`font-mono text-xs`). No app defines `--font-mono`, so Tailwind's default `ui-monospace` stack is used. Every app defines `--font-label` as Outfit (`apps/web/src/app/globals.css:241`, `apps/shop/src/app/base.css:148`, `apps/art/src/app/base.css:158`, `apps/account/src/app/globals.css:87`, `apps/shop-admin/src/app/globals.css:52`). | 4.6 |
| NEW-2 | Bid web (lot gallery viewer, lot quick look) | Colour: placeholder tone | inconsistent | The viewer is near-black, and its placeholder asks for `tone="dark"`, yet in light theme the placeholder draws as a light grey hatched box with grey text. It looks like a hole punched in the viewer. | `apps/web/src/components/gallery/parts/gallery-media-placeholder.tsx:20` (`tone="dark"` for `lightbox`). `media-placeholder.tsx:24-39`: the `dark` tone maps to the theme tokens `bg-surface-container-low` (#f3f3f3 in light, `apps/web/src/app/globals.css:67`) and `text-on-surface-variant`, so it follows the page theme, not the tone. The other `tone="dark"` users have the same gap: `deferred-live-iframe.tsx:62`, `(task)/onboarding/recommendations/page.tsx:108`. | 4.6 |
| NEW-3 | Bid web (lot gallery viewer, lot quick look, saleroom day gallery) | Colour: viewer backdrop | inconsistent | With the viewer open, the page behind it shows through faintly: headings, the header and images can be seen. It competes with the artwork. | `backgroundColor: "rgb(0 0 0 / 0.92)"` in `apps/web/src/components/gallery/engine/gallery-lightbox.tsx:105` and `apps/web/src/components/gallery/engine/media-lightbox.tsx:103`. | 4.6 |
| NEW-4 | Bid web (saleroom day gallery) | States: loading placeholder | inconsistent | Opening an auction-day photo shows the image library's own spinner and error icon, not the LAX hatched placeholder the lot gallery shows. | `apps/web/src/components/gallery/engine/media-lightbox.tsx:92-106` passes no `render` (no `iconLoading`/`iconError`), so yet-another-react-lightbox draws its defaults. Compare `gallery-lightbox.tsx:27-38` (`lightboxRender` with `GalleryMediaPlaceholder`). The day gallery's own thumbnails already label their placeholders "Auction day photo" (`day-gallery/day-media-thumbnail.tsx:87`). | 4.6 |

## Fix groups

### 1. Staff kit (`@auction/staff-ui`)

Bid admin and LAX Admin share this kit. Most staff rows come from one app going around it. Each fix lands in the kit
first, as a code-only PR, and then each app adopts it in its own PR.

#### 1.1 Step-up and confirmations

- **Closes:** STF-1, STF-2, STF-3, STF-4 †, STF-60, STF-61, STF-62.
- **Fix:** Use the kit `useStaffStepUp`/`StepUpDialog` everywhere, and delete Bid's `handleStaffStepUp` and LAX's own
  `use-admin-action` step-up branch.
  - Give `StepUpDialog` an `error` prop that shows an inline Notice.
  - Export `StepUpNotice`.
  - Add one `refundConfirmCopy(amount)` helper, and write the "Cancel" rule into the `ConfirmActionDialog` docs.
  - *Reason:* FBK-7 already describes the kit dialog, and both apps use it for payments and payouts. One path stops staff
    losing typed work and removes the toast-then-redirect.
- **Apps:** Bid admin, LAX Admin.
- **Visible-change risk:** Medium. About 20 Bid actions gain a "Confirm it's you" dialog instead of a toast and redirect.
  LAX Refund and Retry refund gain a dialog. Typed-confirmation drops from 5 to 3 Bid actions (STF-62). The owner should
  confirm that list.
- **PRs:**
  1. staff-ui: `StepUpDialog` `error` slot, export `StepUpNotice`, and document the Cancel rule. No visible change.
  2. Bid admin: replace `handleStaffStepUp` with `useStaffStepUp` (STF-1, STF-2), split by area if the diff passes about
     400 lines (people, then sales and desk).
  3. LAX Admin: RefundDialog and Retry refund on `useAdminAction` with `stepUpAction`. Editors use `StepUpNotice` (STF-3,
     STF-4).
  4. Bid admin: one refund confirm helper (STF-60), Cancel wording (STF-61) and typed confirmation trimmed to three (STF-62).

#### 1.2 Feedback: toasts, form errors, dialogs

- **Closes:** STF-59, STF-63, STF-64, STF-65, STF-66, STF-67, STF-68, and CSW-64, which is the same `notify.ts`
  durations seen from the client workspace.
- **Fix:** Route all staff feedback through the kit.
  - LAX imports the kit `StaffFormDialog`.
  - Bid's `notify` uses the kit durations and `toastUndo`.
  - Errors staff must act on stay in the dialog or in a Notice beside the control.
  - Every form with two or more fields shows `FormErrorSummary`.
  - *Reason:* the kit already does each of these correctly. The defects are forks and wrappers that drop behaviour.
- **Apps:** Bid admin, LAX Admin, and Bid web client workspace for CSW-64.
- **Visible-change risk:** Low to medium.
  - Toast timings change from 6s and 8s to 5s and 10s.
  - "X archived" gains Undo.
  - Validation toasts become summaries.
  - LAX dialogs stop closing while a request is pending.
- **PRs:**
  1. LAX Admin: delete the `StaffFormDialog` fork and import the kit one (STF-59).
  2. Bid web and Bid admin: `notify` forwards `action`, uses `TOAST_DURATION_MS`, and the direct `sonner` imports are
     removed (STF-63, STF-64, CSW-64).
  3. Bid admin: remove `notifyAdminFormValidation` toasts and add `FormErrorSummary` to sale setup, attach lot and the role
     dialog (STF-68). Move Bid's errors out of toasts (Bid part of STF-65).
  4. LAX Admin: show framing, production, help and enquiry failures inline (LAX part of STF-65). Always pass every error to
     the summary on forms with two or more fields (STF-67).
  5. Both: toast copy names the object, with no full stops (STF-66).

#### 1.3 Staff states: route error, no access, loading, session

- **Closes:** STF-7, STF-8, STF-9 †, STF-10, STF-11, STF-12, STF-13, STF-43, STF-74. This also closes the LAX Admin
  half of IDS-31.
- **Fix:** Add one kit `RouteErrorState`:
  - The nav label as the title.
  - "Back to overview", then "Try again" as the primary action, last (STF-10; the kit puts the primary action last).
  - A report hook.

  Both apps' `error.tsx` files use it. LAX gets `app/error.tsx` and an inline-styled `app/global-error.tsx`. LAX
  `AdminFetchState` renders `AccessDeniedState` with roles, and passes `failed` into `ListPage` `error`.
  *Reason:* STF-10 shows three wordings for one state. The kit already owns `ErrorState` and `AccessDeniedState`, so this
  adds a template, not a new pattern.
- **Apps:** Bid admin, LAX Admin.
- **Visible-change risk:** Low to medium. Error and no-access pages get new wording. LAX lists keep their frame on failure.
  LAX shows loading skeletons for the first time.
- **PRs:**
  1. staff-ui: `RouteErrorState`, a capital letter at the start of the `AccessDeniedState` sentence, and the default list
     error title "X could not load". No visible change until used, apart from the capital.
  2. LAX Admin: `app/error.tsx` and `app/global-error.tsx` (STF-9, IDS-31 LAX).
  3. LAX Admin: `(staff)/loading.tsx` and per-list skeletons with real titles (STF-7).
  4. LAX Admin: lists keep their frame on failure, `AccessDeniedState` for `forbidden`, and the resource in sentence case
     (STF-8, STF-12).
  5. Bid admin: `RouteErrorState` in every admin `error.tsx`, titles from the nav, a neutral fallback skeleton, and one verb
     (STF-10, STF-11, STF-13, STF-43).
  6. LAX Admin: `redirectToSignIn(pathname)` so staff return to their page (STF-74).

#### 1.4 Lists (`ListPage`, `DataTable`, export, ⌘K)

- **Closes:** STF-5, STF-6, STF-14, STF-15, STF-16, STF-17, STF-18, STF-19, STF-20, STF-21, STF-26, STF-27 †, STF-28,
  STF-29, STF-30 †, STF-31, STF-32, STF-76 †.
- **Fix:**
  - Rows open real links (`rowHref`/`pageHref`).
  - The guardrail checks each `<ListPage>` on its own.
  - `ListRecordPager` and a single `CsvExportMenu` move into the kit.
  - `stickyFirstColumn` defaults to on.
  - LAX gets ⌘K record search.

  *Reason:* TBL-8 (R1–R6), NAV-4 and NAV-6 are already in the standard. Bid implements most of them, so moving Bid's
  working pieces into the kit gives LAX the same behaviour without a second build.
- **Apps:** Bid admin, LAX Admin, and Bid web client workspace for STF-76 (checks only).
- **Visible-change risk:** Medium.
  - Lists gain sticky first columns on tablets.
  - LAX records gain "‹ 3 of 50 ›".
  - Exports change their control and count.
  - Filters are added to LAX lists that lacked them (STF-18). The owner should agree the minimum set first.
- **PRs:**
  1. staff-ui: move `ListRecordPager` into the kit and make `stickyFirstColumn` default to true (STF-30). Also: the ⌘K label
     says "pages" when there is no `search`, and `CsvExportMenu` takes "export current filters" (STF-5 kit part, STF-21 kit
     part).
  2. scripts: the list guardrail checks each `<ListPage>`, and From Zoho moves to `rowOpenPending` (STF-15 guardrail,
     STF-17 guardrail).
  3. Bid admin: `rowHref` on the 9 pending lists and `pageHref` on the queues. Payouts special views put the lot first
     (STF-14, STF-16, STF-17).
  4. LAX Admin: `rowHref` on leads, From Zoho and fulfilment (STF-14, STF-15, STF-16).
  5. LAX Admin: read `?list=`, `RecordPager`, and breadcrumbs from `listStateHref` (STF-6).
  6. LAX Admin: ⌘K record search over orders, artworks, artists, clients and enquiries (STF-5).
  7. Both: one export control (STF-21).
  8. Both: list options. `pageSize` everywhere, one date-filter placement, the enquiries labels "Type" and "Assigned to",
     header sorting, and chips from `searchChipLabel` (STF-19, STF-20, STF-28, STF-29).
  9. Bid admin: accounting no-results chips and Clear filters (STF-27). Mobile roles on payouts, submissions and deliveries
     (STF-31).
  10. LAX Admin: delivery quotes on `DataViews`, with one inline action and pagination (STF-26). The minimum filter set
      once agreed (STF-18).
  11. Both: hand-built wide tables move to `DataTable` (STF-32).
  12. `@auction/ui` `RecordRow`: an R1–R6 test, and the check extended to the client lists (STF-76).

#### 1.5 Records (`DetailPage`)

- **Closes:** STF-54, STF-55, STF-56, STF-57, STF-58.
- **Fix:** Add a `DetailPage` `reference` prop that shows `CopyableId` beside the title. Move LAX Order, Lead, Artwork and
  Enquiry onto `DetailPage` with `access` and `rail`, and use `RelatedRecordsSection` on the LAX artist page.
  *Reason:* every Bid record already uses the template, so LAX gets the same shape from the same code.
- **Apps:** LAX Admin, and Bid admin for the reference on lot and sale.
- **Visible-change risk:** Medium. LAX record pages change layout.
- **PRs:**
  1. staff-ui: the `DetailPage` `reference` prop (STF-56 kit).
  2. LAX Admin: the order page on `DetailPage`. Refund becomes secondary and the next fulfilment step becomes primary
     (STF-54 order, STF-55).
  3. LAX Admin: lead and artwork on `DetailPage` (the rest of STF-54).
  4. LAX Admin: the enquiry header, `Timeline` and `MessageThread` (STF-57).
  5. LAX Admin: artist related records (STF-58).
  6. Bid admin: `reference` on lot and sale (the rest of STF-56).

#### 1.6 Staff formats: dates, money, status tones, raw values

- **Closes:** STF-22, STF-44, STF-45, STF-46, STF-47, STF-48, STF-49, STF-50, STF-51, STF-52, STF-53 †.
- **Fix:**
  - Staff code formats only through the kit: `formatStaffDate`/`StaffDate`, `RelativeTime`, `formatStaffMoney`/`StaffMoney`,
    a new `formatStaffMoneyRange`, and `formatStaffExportDate`.
  - Tones come from one shared status-to-tone map, with draft always neutral.
  - Bid's `lib/ui/format` date and money helpers leave admin code.

  *Reason:* the kit formatters already use London time and the house style. The drift comes from two app-local helpers.
- **Apps:** Bid admin, LAX Admin.
- **Visible-change risk:** Medium. Dates gain weekdays and GMT/BST. Negative amounts use a true minus. "Refunded" and
  "Draft" change colour in places.
- **PRs:**
  1. staff-ui: `formatStaffMoneyRange`, a shared status-to-tone map for payment, refund and publishing states, and
     `formatStaffRoles`. No visible change.
  2. Bid admin: dates through the kit (STF-44, STF-45, STF-48 Bid).
  3. LAX Admin: dates through the kit, and one "Saved …" style (STF-46, STF-48 LAX).
  4. docs and kit: the TBL-13 "with time" rule and the "Thu 12 Nov" examples (STF-47).
  5. Both: money through `formatStaffMoney`, `formatGbp` aliased or removed in staff code, one pence rule, and CSV values
     (STF-22, STF-49, STF-50).
  6. Both: status tones from the shared map, counts as `Count` (STF-51, STF-52).
  7. Both: label maps for raw values (STF-53).

#### 1.7 Permissions and read-only

- **Closes:** STF-69, STF-70 †, STF-71, STF-72 †, STF-73 †, STF-75 †.
- **Fix:**
  - `StaffButton` respects the `StaffReadOnly` context.
  - `FormPage` takes `access`, with `ViewOnlyBadge`.
  - Blocked actions use `disabledReason`.
  - Bid gates through `requires`/`Permitted`.
  - One permission sentence names the role.
  - Add a kit `NeedsWiderScreen` notice.

  *Reason:* PRM-1 to PRM-4 are in the standard. LAX already gates through the kit, so Bid moves to the same tool.
- **Apps:** Bid admin, LAX Admin.
- **Visible-change risk:** Low to medium. View-only staff see values instead of greyed controls. Refund shows disabled with
  a reason instead of hiding.
- **PRs:**
  1. staff-ui: `StaffButton` read-only, `FormPage access`, and `NeedsWiderScreen`. No visible change until used.
  2. Bid admin: the sale cover tab hides its actions for view-only staff (STF-69).
  3. LAX Admin: the artwork and merchandise editors use `FormPage access` with `ViewOnlyBadge` (STF-70, after the check on
     test).
  4. LAX Admin: `disabledReason` on Publish, Archive and Link to Zoho, and Refund visible with a reason (STF-71).
  5. Bid admin: `requires`/`Permitted` instead of `canX` filters (STF-72).
  6. Both: one permission-error sentence (STF-73), and `NeedsWiderScreen` on desktop-only tools (STF-75).

#### 1.8 Staff shell, nav, theme, names and colour

- **Closes:** STF-33 †, STF-34 †, STF-35, STF-36, STF-37, STF-38, STF-39 †, STF-40, STF-41, STF-42, IDS-8, IDS-20,
  IDS-21, TCM-7, TCM-9, TCM-27 †.
- **Fix:**
  - The shell owns everything staff see on every page:
    - The banner slot, for impersonation.
    - `data-staff-product` on every portal, so the navy bar also shows in the phone drawer.
    - One staff theme cookie (`lax_staff_theme`) in both apps.
    - One name per tool in `staff-products.ts`, used for tab titles ("%s · Bid admin", "%s · LAX Admin") and the LAX sign-in
      page.
    - One account menu: LAX Account, Keyboard shortcuts, theme and Sign out.
  - One staff colour bridge (`[data-staff-ui]` → `--color-*` aliases of `--lax-*`) replaces LAX Admin's copy, so both
    admins render `@auction/ui` controls alike.
  - Navy stays Bid admin's only accent. It gets its dark value (#a5b7e9) on the tile and the active-nav bar. The file
    dropzone uses ink.

  *Reason:* one accent per product (navy is Bid only), and one shell for both tools.
- **Apps:** Bid admin, LAX Admin, hosted sign-in (IDS-20 copy).
- **Visible-change risk:** Medium.
  - Bid admin dark mode surfaces shift to the lax palette (TCM-7).
  - Tab titles change.
  - The Bid admin home is renamed "Overview".
  - Nav groups change (STF-36). The owner should agree the group set first.
- **PRs:**
  1. staff-ui: `data-staff-product` on the drawer and all `STAFF_LAYER` portals (STF-34). Navy on dark via
     `--brand-midnight-on-dark` (TCM-9). The dropzone uses ink (STF-35).
  2. staff-ui: the colour bridge, and LAX Admin's `light-dark()` copy deleted (TCM-7).
  3. staff-ui and both apps: product names and title templates. Hosted copy and the LAX login say "LAX Admin" with the plain
     LAX mark, no uppercase (STF-41, IDS-8, IDS-20, IDS-21).
  4. Both: the same account menu items, and `formatStaffRoles` (STF-39).
  5. Both: `STAFF_THEME_COOKIE` with server-side attributes, and the ⌘K theme command in Bid (STF-40).
  6. Bid admin: the impersonation banner in the `banner` slot, on staff tokens (STF-33).
  7. Bid admin: charts read staff tokens in light and dark (TCM-27).
  8. Both: nav counts are attention or neutral only, and the bell uses `formatCount` (STF-38).
  9. Bid admin: "Overview" naming (STF-37). Both: sentence-case fixes (STF-42).
  10. Both: regroup the nav once the owner agrees the groups (STF-36).

#### 1.9 Staff guardrails and dead code

- **Closes:** STF-23, STF-24, STF-25.
- **Fix:** The legacy-UI guardrail follows imports from admin files and bans `@auction/ui/lax` in admin. Its stale
  allowlist entries go. The `/admin/kit` sheet shows `ListPage` in every state. The unused legacy list shells are deleted.
  *Reason:* the guardrails are what keep groups 1.1 to 1.8 from drifting back.
- **Apps:** Bid admin, LAX Admin, scripts.
- **Visible-change risk:** None, apart from `/admin/kit`, which only staff see.
- **PRs:**
  1. Delete the dead shells and helpers (STF-25).
  2. Tighten the guardrail, and assign-menu uses the kit `Field` (STF-23).
  3. Add `ListPage` sections to `/admin/kit` (STF-24).

### 2. Shared client shell (`@auction/marketing-ui`, `@auction/branding`, hosted sign-in)

#### 2.1 Legal entity and product names

- **Closes:** IDS-1, IDS-2, IDS-3, IDS-4 †, IDS-17, IDS-38, IDS-42.
- **Fix:**
  - Every company mention reads from `legalEntityFor(product)`, and every product name from `LAX_PRODUCT_NAMES`.
  - Bid's manifest is generated from `@auction/branding` (a `manifest.ts` with name "LAX Bid").
  - The legacy logo alt text becomes "LAX Bid".
  - Account and hosted footers use `productCopyrightLine`.

  *Reason:* the source of truth already exists in `packages/branding/src/legal-entity.ts`. The defects are hard-coded
  strings that bypass it.
- **Apps:** Bid web, LAX Account, hosted sign-in, `apps/api` (invitation email), `apps/event` manifest.
- **Visible-change risk:** Low. The words change, not the look.
- **Owner decisions first:**
  - IDS-3: which Bid mentions really mean the Marylebone gallery.
  - IDS-17: whether the family bar uses "LAX Bid" in the documented order, or the doc is updated to domain-style names.
  - IDS-42: Bid's company number.
- **PRs:**
  1. Bid web: `manifest.ts` from branding, and the `apps/event` manifest name (IDS-1).
  2. Bid web: logo alt "LAX Bid" (IDS-2), and "your LAX Account is secured" (IDS-4 web part).
  3. Bid web and branding: company mentions through `legalEntityFor("bid")` (IDS-3).
  4. hosted-auth and api: remove `companyName`, and "LAX Bid" in the invitation (IDS-4 remaining).
  5. Account and hosted-auth: `productCopyrightLine("account")` (IDS-38).
  6. branding: family bar names and order, after the owner's decision (IDS-17).
  7. branding and marketing-ui: company number and registered office in footers, after the owner confirms the number
     (IDS-42).

#### 2.2 Page metadata: titles, theme colour, manifest, language, social images, icons

- **Closes:** IDS-5, IDS-6, IDS-7, IDS-9, IDS-10, IDS-11, IDS-27 †, IDS-28, IDS-29 †, IDS-30, CSW-90.
- **Fix:** `@auction/branding` exports:
  - `productTitleTemplate(product)`, giving "%s · Product".
  - `laxViewport()`, for the theme colour from the shared surface tokens.
  - `LAX_LANG = "en-GB"`.
  - `laxWebManifest(product)`.
  - `laxOgImage(product)`, which draws Montserrat and the product's existing lockup.

  Every root layout uses them, and hosted sign-in emits the same meta tags.
  *Reason:* each row is the same choice made separately per app, and one helper per choice ends the drift.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, LAX Admin (title template and viewport), hosted sign-in.
- **Visible-change risk:** Low to medium.
  - Browser tabs change separator.
  - Mobile toolbar colour now matches across products.
  - Shared Shop and lax.art links gain a card.
  - Bid's card changes from Georgia to Montserrat.
- **lax.art logo rule:**
  - IDS-27: lax.art's social card draws the current lax.art lockup unchanged.
  - IDS-29: only Bid, Shop and Account get product icons. lax.art keeps its current icon. The opaque
    `apple-touch-icon` background is checked on test first, and if the owner considers the icon part of the logo,
    lax.art is left out.
- **PRs:**
  1. branding: the helpers above. No visible change.
  2. All apps: `lang="en-GB"` (IDS-30, CSW-90).
  3. Shop, lax.art and Account: title templates, and every page passes only its name. Missing titles are added (IDS-5,
     IDS-6, IDS-7). Bid client default "LAX Bid" (IDS-9).
  4. All apps and hosted-auth: `laxViewport()` (IDS-10).
  5. Bid, Shop, lax.art, Account and LAX Admin: `manifest.ts` and `appleWebApp.title`. Bid drops the orientation lock (IDS-11).
     Whether Shop and lax.art are installable is the owner's call.
  6. Bid: the OG renderer on Montserrat with the Bid lockup (IDS-28).
  7. Shop and lax.art: default `opengraph-image.tsx`, with the root `openGraph` spread into page metadata (IDS-27).
  8. branding: product icons for Bid, Shop and Account, and Bid on `laxFaviconMetadataIcons` (IDS-29).

#### 2.3 Header, logo, menus and phone bars

- **Closes:** IDS-12, IDS-13, IDS-14, IDS-16, IDS-18, IDS-19, IDS-22, IDS-23, IDS-24, IDS-25 †, IDS-26, TCM-16, CSW-86,
  CSW-91.
- **Fix:** Every client header, menu and phone bar is built from the marketing kit:
  - `LaxLockup` (Bid workspace, Bid task and onboarding pages).
  - `MarketingAccountEntry` with one menu skeleton and the label "Account menu, {name}".
  - `MarketingPhoneMenu`.
  - `MarketingBottomTabBar`.
  - One `LaxAvatar`.
  - One `SkipLink` with `MAIN_ID`.
  - One overflow rule in the page shell.

  The legacy `SITE_LOGO_*` files are retired.
  *Reason:* the public Bid, Shop and lax.art headers already use these parts. The rows are the surfaces that still
  hand-build them.
- **Apps:** Bid web (workspace, task and onboarding pages), LAX Account, LAX Shop and lax.art (menu label, avatar, skip
  link).
- **Visible-change risk:** Medium to high. The Bid workspace and task pages get the Bid lockup and a family-standard header.
  The Account header and phone menu change.
- **lax.art logo rule:** IDS-19 is reduced to the header height and breakpoint only (`lg`, 56/72px). The proposed
  `art-compact` lockup is dropped, and lax.art's lockup and ".ART" tag stay exactly as they are. If matching the breakpoint
  would change which lax.art lockup shows at 768–1023px, IDS-19 is left open and recorded as a deliberate difference.
- **PRs:**
  1. Bid web: the workspace top bar on `LaxLockup` (`bid`/`bid-compact`), labelled "LAX Bid home", and the legacy logo files
     deleted (IDS-12).
  2. Bid web: task and onboarding pages on `LaxLockup`, and the link "Back to LAX Bid" (IDS-13, IDS-14).
  3. Bid web: family links in the workspace "More" sheet (IDS-16). The workspace and personal client tab bars on
     `MarketingBottomTabBar` (IDS-25, after the check on test).
  4. marketing-ui: one account-menu skeleton and trigger label (IDS-22, IDS-23). One `LaxAvatar` (TCM-16).
  5. Account: `MarketingAccountEntry`, `MarketingPhoneMenu`, `aria-label` and focus ring on the logo, and `account-compact`
     below `lg` (IDS-18, IDS-24, IDS-26).
  6. `@auction/ui`: `SkipLink`, `MAIN_ID` and `tabIndex={-1}` on every main. Hosted copies the wording (CSW-91).
  7. marketing-ui: one overflow safety net in the page shell for lax.art and Account (CSW-86).
  8. Header height and breakpoint alignment, within the lax.art logo rule (IDS-19).

#### 2.4 Footer, legal links and consent

- **Closes:** IDS-37, IDS-39, IDS-40, IDS-41, IDS-43, IDS-44, CSW-38, CSW-83, CSW-85 †.
- **Fix:** Add a compact footer and one footer link to `MarketingFooter`, with one legal-document name map and one consent
  kit (banner plus settings, same hash `#cookie-settings`). `LegalDocument` renders sentence-case headings and "Last updated"
  through `@auction/datetime`. Bid's policy tables move to `LegalPolicyPage` blocks.
  *Reason:* Shop and lax.art already render legal content from `marketing-ui`. Bid and Account are the outliers.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in.
- **Visible-change risk:** Medium. The Bid cookie banner changes layout. Footer links gain an underline on hover and a 44px
  row on touch. Document names change in menus.
- **Owner and content decision first:** IDS-39 (an Account privacy notice and terms, or an index of each operator's
  documents).
- **PRs:**
  1. marketing-ui: one footer link and a compact footer. Bid, Shop and lax.art adopt the footer link (CSW-38). lax.art passes
     its heading id (IDS-44).
  2. Bid web: the compact footer on the workspace and task layouts (IDS-37).
  3. marketing-ui: the legal-document name map (IDS-40), and `LegalDocument` headings and dates (IDS-41).
  4. Bid web: cookie and shipping tables on `LegalPolicyPage` (CSW-83).
  5. Bid web: consent bar buttons below `md`, as a stopgap (CSW-85). Then marketing-ui gets one consent kit adopted by Bid
     and lax.art (IDS-43).
  6. Account and hosted-auth: per-product legal links, after the content decision (IDS-39).

#### 2.5 Theme switch

- **Closes:** TCM-26.
- **Fix:** Add one shared theme module (key `lax_theme`, read cookie first, then storage, then the OS) and one toggle with
  the shared reveal for Account. The product passes its theme to hosted sign-in.
  *Reason:* four storage schemes for one preference.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in.
- **Visible-change risk:** Low. Account gains the circle reveal, and the sign-in page matches the product theme.
- **PRs:**
  1. marketing-ui: the theme module. Shop and lax.art adopt it.
  2. Account: the toggle and storage key migrated.
  3. hosted-auth: read the theme passed by the product.

### 3. Type, colour and motion tokens (`@auction/branding` lax-system, `@auction/ui/lax`)

#### 3.1 Bid accents and contrast

- **Closes:** TCM-1, TCM-2, TCM-3, TCM-28, TCM-29.
- **Fix:**
  - Retire `accent-gold`, `accent-blue`, `accent-brand` and `lot-orange` as accents.
  - Warnings use `--lax-warning-*`, live states `--lax-live-dot`, identity the product accent (navy), and icons
    `on-surface-variant`.
  - Undefined utilities are replaced.
  - Add a CI check that every colour utility resolves.

  *Reason:* one accent per product (navy is Bid only), and the orange pairs fail WCAG AA.
- **Apps:** Bid web (public, workspace, saleroom display), Bid admin (role pills, TCM-28 staff ticks).
- **Visible-change risk:** Medium. Gold, blue and orange disappear from Bid. Warnings become the shared warning tone.
- **PRs:**
  1. Bid web: orange ribbon and compliance pills on the shared warning tone (TCM-2). Sale-format chips neutral and
     `CompareDelta` positive on `--lax-success-fg` (TCM-3). Both broken rows go first, ahead of the wider TCM-1.
  2. Bid web and Bid admin: `bg-lax-sunken` and `text-staff-success-fg`, plus the resolving-colour CI check (TCM-28).
  3. Bid web: retire gold, blue and orange (TCM-1), one surface per PR: lot timer, role pill, participation band.
  4. Bid web: the saleroom display, role pills and live feed on lax status tokens (TCM-29).

#### 3.2 One shared palette

- **Closes:** TCM-4, TCM-5, TCM-6, TCM-8, TCM-10, TCM-11, TCM-17, TCM-18, TCM-30, TCM-31.
- **Fix:**
  - Every product's `--color-*` (error, success, ink, muted, field edge, card radius, shadows) aliases the lax-system role
    tokens.
  - Accents are declared once as `--brand-accent-{bid,shop,account}` primitives, plus their on-dark values.
  - Email reads the same tokens.

  *Reason:* lax-system is already the documented source, and each row is a product copy that drifted from it.
- **Apps:** All six, hosted sign-in, email.
- **Visible-change risk:** Medium, but subtle. Near-identical reds, blacks and greys converge. Card corners become 12px on
  lax.art and Account. Bid shadows flatten.
- **PRs:**
  1. branding: accent primitives in `brand-primitives.css` from `PRODUCT_ACCENTS*` (TCM-8). No visible change.
  2. Each app plus hosted-auth: status, ink and muted aliases (TCM-4, TCM-5). One app per PR.
  3. branding and hosted-auth: one field edge (TCM-6).
  4. Each app: `--radius-card` (TCM-17), and the Tailwind shadow scale mapped to lax levels (TCM-18).
  5. email: links in ink and underlined, source-of-funds literals replaced, and the 6px/12px radius (TCM-10, TCM-11).
  6. marketing-ui: cover literals on lax tokens in a forced light scope (TCM-30).
  7. docs: the colour rule updated. The ring is ink everywhere, and Shop's aubergine links are recorded as the exception
     (TCM-31).

#### 3.3 Type scale, case and weight

- **Closes:** TCM-12, TCM-13, TCM-14, TCM-15, TCM-19, CSW-107, CSW-108.
- **Fix:**
  - Use one client page-title style (`pageTitleClass`). Words are at least `text-lax-12`, with 11px only for digits and kbd.
  - `uppercase` and wide tracking are removed at the source in `@auction/ui` and Bid, and then
    `marketing-sentence-case.css` is deleted.
  - Weights are capped at 600, with the saleroom display as the documented exception.
  - Lucide icons with stroke 1.75 everywhere.
  - Add a lint for `text-[<12px]`.

  *Reason:* the house rule is sentence case and the LAX type scale starts at 12. Shop and lax.art already cancel the caps,
  so fixing the source makes Bid match with no change on Shop or lax.art.
- **Apps:** Bid web, Bid admin, LAX Shop, lax.art, LAX Account, hosted sign-in, LAX Admin (stroke rule only).
- **Visible-change risk:** High on Bid. Capitals and bold go from many labels, and small labels grow. Low elsewhere.
- **Faces:** Montserrat and Outfit only. No PR adds a face.
- **PRs:**
  1. `@auction/ui` and Bid: remove `uppercase` and wide tracking, one component family per PR. Then delete
     `marketing-sentence-case.css` (TCM-14, CSW-108).
  2. Bid web: Title Case headings to sentence case (CSW-107).
  3. `@auction/ui`, `@auction/staff-ui` and Bid: weights capped at 600 (TCM-15).
  4. All: off-scale sizes raised, plus the lint (TCM-13).
  5. Account, Shop and hosted-auth: one page-title style (TCM-12).
  6. Account: Lucide icons. The root sets stroke 1.75 (TCM-19).

#### 3.4 Motion and reduced motion

- **Closes:** TCM-20, TCM-21, TCM-22, TCM-23, TCM-24 †, TCM-25, CSW-92, CSW-93.
- **Fix:**
  - Map Tailwind's default duration and easing to `--lax-motion-*`, and add the editorial reveal durations to MO1 as named
    tokens.
  - Add one kit `ProgressBar` that scales with `transform`, one `LiveDot` and the kit `Skeleton` everywhere.
  - Keep one token-level reduced-motion switch in `lax-system.css`, which replaces the `*` blanket rules, and add
    `motion-reduce:animate-none` on the kit spinner.
  - Export a `scrollBehavior()` helper for in-page jumps.
  - Delete the unused keyframes.

  *Reason:* `docs/design/motion.md` already asks for tokens only, compositor-only properties and MO13 reduced motion.
- **Lenis rule:** nothing in this group edits `lenis-engine.ts` or its options. `scrollBehavior()` is for native
  `scrollIntoView` and `scrollTo` calls only. When Lenis runs, `html.lenis` already forces `scroll-behavior: auto`.
- **Apps:** All six, hosted sign-in.
- **Visible-change risk:** Low to medium. Timings align. Progress bars animate with `transform`. Reduced-motion users keep
  short fades on Bid.
- **PRs:**
  1. branding: MO1 editorial tokens, old names aliased, `--motion-duration-fast` defined, and reduced motion zeroed at token
     level (TCM-21, CSW-92).
  2. `@auction/ui`: the Tailwind duration and easing map, and the literals replaced in the kits (TCM-20 kits). Apps follow
     in one PR each.
  3. `@auction/ui`: `ProgressBar`, adopted by upload and progress bars. The staff sidebar and mega-menu use opacity and
     transform (TCM-22).
  4. `@auction/ui`: `Skeleton` and `LiveDot` adoption (TCM-23).
  5. Bid web and Account: drop the blanket reduced-motion rules, and add the spinner `motion-reduce` (TCM-24, after the
     check on test).
  6. marketing-ui: `scrollBehavior()`, adopted in Bid and lax.art (CSW-93).
  7. Bid web: delete the unused keyframes and move the rest onto tokens (TCM-25).

### 4. Empty, loading and error states

#### 4.1 Crash pages, route errors and maintenance

- **Closes:** IDS-15, IDS-31, IDS-32 †, IDS-34, IDS-35, CSW-39, CSW-40 †, CSW-41, CSW-43 †, CSW-46, CSW-47, CSW-48,
  CSW-50, CSW-51, CSW-52.
- **Fix:**
  - Add one shared, inline-styled `GlobalErrorPage`:
    - A product prop.
    - The LAX mark as inline SVG.
    - A plain `<main>` with an inner live region.
    - "Try again" and "Go to the {product} home page".
    - `lang="en-GB"`.
  - Add one shared route-error state on lax `EmptyState`. It reports through `useReportRouteError`, shows "Reference
    {digest}" and announces by one rule.
  - Add a shared copy table: contractions, no "Please", "Try again in a moment."
  - Add a static maintenance page per product lockup.

  *Reason:* lax.art's inline-styled global error is the only one that works without the root CSS. The rest copy it.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, and LAX Admin for the global error (with 1.3).
- **Visible-change risk:** Medium. Crash and error pages change look and wording everywhere. "Back to gallery" goes from Bid.
- **PRs:**
  1. `@auction/ui`: `GlobalErrorPage` and the copy table. No visible change.
  2. Account: `global-error.tsx` (IDS-31 Account, CSW-39).
  3. Bid, Shop and lax.art: adopt `GlobalErrorPage`, which fixes the landmark (IDS-32, CSW-40, CSW-41).
  4. Shared route-error state, adopted product by product: Bid, then Shop, then lax.art with a way home, then Account (IDS-34,
     CSW-46, CSW-47, CSW-48, CSW-52, IDS-15).
  5. Shop, lax.art and Account: `useReportRouteError` and the reference line (CSW-50, CSW-51).
  6. Shop: merchandise error and loading on `CatalogueRouteError` and `ShopRouteLoading` (CSW-43).
  7. branding and infra: the static maintenance page and the edge config (IDS-35). This needs an infra owner.

#### 4.2 404 pages

- **Closes:** IDS-33, IDS-36, CSW-44 †, CSW-45, CSW-61, CSW-62.
- **Fix:** Every client 404 renders `MarketingNotFound` ("We can’t find that page") with links for its context. Staff keep
  `NotFoundState`. Hosted error pages use curly apostrophes and gain "Contact support". Shop's slug routes answer a real
  404 (no `loading.tsx` above `notFound()`), covered by a status test.
  *Reason:* Shop, lax.art, Account and Bid marketing already use `MarketingNotFound`.
- **Apps:** Bid web, LAX Shop, hosted sign-in.
- **Visible-change risk:** Low to medium. Bid root, client and task 404s change design and wording.
- **PRs:**
  1. Shop: remove `artists/[slug]/loading.tsx`, or add an existence-check layout, plus a `page-status` test (CSW-44, after the
     `curl -I` check on test).
  2. Bid web: root, client and task 404s on `MarketingNotFound` (IDS-33, CSW-45).
  3. Shop: "Back to LAX Shop", and the artist and category 404 voice (CSW-62).
  4. hosted-auth: curly apostrophes and "Contact support" (IDS-36, CSW-61).

#### 4.3 Empty, load-error, unavailable and no-access states

- **Closes:** CSW-42 †, CSW-53, CSW-54, CSW-55, CSW-56, CSW-57.
- **Fix:** Everything uses lax `EmptyState`. The old `components/ui/empty-state` is deprecated. There is one load-error
  component with page and section sizes, and `AccessDeniedState` for no permission. Failed exports go to an "Export
  unavailable" page. Account gets `account/loading.tsx`.
  *Reason:* the design system already names lax `EmptyState`, and Bid uses it in 16 places.
- **Apps:** Bid web (client workspace), LAX Account.
- **Visible-change risk:** Medium. Account's empty and error states change from centred and dashed to the lax style.
- **PRs:**
  1. Bid web and Account: failed CSV exports redirect to a page (CSW-57). This goes first because it is a broken row.
  2. Account: `loading.tsx` with a shell skeleton (CSW-42, after the check on test).
  3. Account: lax `EmptyState` and `AccessDeniedState` for selling (CSW-53 Account, CSW-55, CSW-56).
  4. Bid web: one load-error component, and `DashboardEmptyState` on lax (CSW-53 Bid, CSW-54).

#### 4.4 Offline and session expiry

- **Closes:** CSW-58, CSW-59 †, CSW-60 †.
- **Fix:** Move Bid's offline hook and banner into `@auction/marketing-ui`, and mount them in every client root. The Bid
  service worker precaches an offline page. Hosted sign-in reads a `reason` that products pass and shows "Your session
  timed out. Sign in again to continue."
  *Reason:* Bid's banner already works, so the other products get the same one.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in.
- **Visible-change risk:** Low. It only shows when offline or when a session has expired.
- **PRs:**
  1. marketing-ui: the offline banner, mounted in Shop, lax.art and Account (CSW-58).
  2. Bid web: the service worker offline fallback (CSW-59).
  3. hosted-auth: the session-expired notice, with Bid and Account passing the reason (CSW-60).

#### 4.5 Toasts and notices

- **Closes:** CSW-63, CSW-65 †, CSW-66, CSW-67, CSW-80. CSW-64 is closed in 1.2.
- **Fix:** Use one toast spec, the lax toaster (bottom-right on desktop, bottom with the bar offset on phones, 5s/10s, 24px
  close), everywhere, including Shop and lax.art. One-off toasts go through it. The shared `Alert` takes its role by
  variant (status by default), and Account and lax.art move to lax `Notice`.
  *Reason:* the lax toaster already meets the size and timing rules.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account.
- **Visible-change risk:** Medium. Bid public toasts move from the top centre to the bottom.
- **PRs:**
  1. Bid web: the workspace toaster gets the bottom-bar offset (CSW-65 workspace part).
  2. `@auction/ui`: the base toaster close at `size-6` (CSW-66). `Alert` role by variant (CSW-80).
  3. Bid web: public pages on the lax toaster (CSW-63, CSW-65 public part).
  4. Shop and lax.art: mount the toaster. lax.art's favourite error and Bid's query toast go through it (CSW-63, CSW-67).

#### 4.6 Media placeholder and image viewers (includes the new findings)

- **Closes:** NEW-1, NEW-2, NEW-3, NEW-4, CSW-81 †.
- **Fix:**
  - **NEW-1:** in `MediaPlaceholder`, change only the label's face from `font-mono` to `font-label`, which is Outfit in every
    app. Size, colour, tracking and layout stay the same.
    *Reason:* monospace breaks the Montserrat/Outfit rule wherever the label shows. A lightbox-only override would leave the
    same mono label on Shop, lax.art, Account and staff thumbnails, so the fix belongs in the shared component, limited to
    that one property.
  - **NEW-2:** make `tone="dark"` mean dark whatever the page theme. Draw the dark tone with lax role tokens
    (`bg-lax-sunken`, `text-lax-line` hatch, `text-lax-muted` label) inside a `[color-scheme:dark]` scope on the
    placeholder root. The `light-dark()` pairs then resolve to their dark values. The `light` and `auto` tones are unchanged.
    *Reason:* the dark tokens in `tokens-dark.css` sit on `html.dark`, so a local class cannot reach them. lax-system's
    `light-dark()` pairs follow `color-scheme`, which can be set per element (the same technique as TCM-30).
  - **NEW-3:** make the viewer backdrop opaque (`rgb(0 0 0)`) in both lightbox adapters. Keep it in one shared
    `LIGHTBOX_STYLES` constant in `gallery/engine` so the two adapters cannot drift.
    *Reason:* the viewer is a full-screen takeover, and the 8% show-through competes with the artwork. It also tints the
    placeholder.
  - **NEW-4:** move `lightboxRender` into a shared `gallery/engine/lightbox-render.tsx` that takes a label, and pass it from
    `MediaLightbox` with the label "Auction day photo", which the day-gallery thumbnails already use.
    *Reason:* the day gallery is the only Bid viewer that still shows the library default, and the lot gallery has a working
    render.
  - **CSW-81:** Shop order thumbnails and Account work thumbnails use `MediaImage`, and the label copies move into
    marketing-ui.
- **Apps:**
  - Bid web for NEW-2, NEW-3 and NEW-4. The NEW-2 change also reaches the two other `tone="dark"` users (the deferred live
    iframe and onboarding recommendations), which sit on dark frames.
  - Every product for NEW-1, which reaches the label of every labelled placeholder: Bid web, LAX Shop, lax.art, LAX Account,
    and Bid admin and LAX Admin through `RecordThumbnail`.
  - LAX Shop and LAX Account for CSW-81.
- **Visible-change risk:**
  - NEW-1: Low, but family-wide. The label face changes from monospace to Outfit wherever a placeholder label shows. Nothing
    else about the placeholder changes. The PR lists every surface with screenshots.
  - NEW-2: Low. The viewer placeholder turns dark in light theme. Two other dark-tone users change only in light theme.
  - NEW-3 and NEW-4: Low. These are Bid viewers only.
- **PRs:** ship in this order, because each one is independent and small.
  1. Bid web: the opaque backdrop through a shared `LIGHTBOX_STYLES` (NEW-3).
  2. Bid web: shared `lightboxRender`, used by `MediaLightbox` (NEW-4).
  3. `@auction/ui`: the `tone="dark"` fixed-dark scope (NEW-2).
  4. `@auction/ui`: the label face set to `font-label` (NEW-1).
  5. Shop and Account: thumbnails on `MediaImage` (CSW-81, after the check on test).

### 5. Words and formats

#### 5.1 Product words and copy rules

- **Closes:** CSW-49, CSW-74, CSW-109, CSW-110, CSW-111, CSW-112, CSW-113, CSW-114.
- **Fix:**
  - One shared copy list:
    - "Two-step verification".
    - "Create account".
    - "Close".
    - "Watching", "Watch" and "Stop watching" on Bid. "Favourites" on lax.art is recorded as deliberate.
    - "LAX Account", not "LAX Identity".
  - A copy lint for straight apostrophes and US spellings in user-facing strings.
  - One shared callback-error map in `packages/auth`.

  *Reason:* each term already has a majority usage. The lint stops it drifting again.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in, email.
- **Visible-change risk:** Low. Words only.
- **PRs:**
  1. packages/auth: the shared callback-error map, saying "LAX Account" (CSW-112).
  2. Bid web and email: "Two-step verification" (CSW-109). Bid: US spellings fixed (CSW-113).
  3. Bid web: watch naming (CSW-110).
  4. hosted-auth and products: "Create account" (CSW-111). Close labels (CSW-74).
  5. tooling: the apostrophe and spelling lint, and the existing strings converted (CSW-49).
  6. Bid web: decide and apply one lone-email-signup label pattern (CSW-114).

#### 5.2 Dates and money for clients and email (`@auction/datetime`, money helpers)

- **Closes:** CSW-95, CSW-96, CSW-97 †, CSW-98, CSW-99, CSW-100, CSW-101, CSW-102, CSW-103, CSW-104, CSW-105, CSW-106.
- **Fix:**
  - `@auction/datetime` exports the only date-only, zoned date-time, range and relative formatters. They use London time,
    with no `engineSept`.
  - The money helpers export only `formatGbp`, `formatGbpWhole`, `formatPriceRange` and `formatEstimateRange`, all in whole
    pounds with a spaced en dash.
  - Product wrappers and email copies are removed.

  *Reason:* the house style already exists in `date-style.ts`. Every row is a local formatter that bypasses it.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, email, `packages/shop-portal`, `packages/domain`.
- **Visible-change risk:** Medium. Many dates and prices change format slightly, for example "Sep", zone labels and pence
  dropped on cards.
- **Owner decision first:** CSW-99 (long or short dates in email).
- **PRs:**
  1. Bid web: the price slider label (CSW-102). This is a broken row, so it goes first.
  2. Bid web: client deadlines through `formatWhen(…, London)` (CSW-97).
  3. `@auction/datetime`: one date-only and one relative formatter, with the product wrappers removed (CSW-95, CSW-101).
  4. shop-portal and Shop: zoned `formatShopDateTime` (CSW-96). lax.art and Shop: ranges and London time (CSW-100).
  5. All: zone labels, `engineSept` removed, and contact hours from `openingHoursSentence` (CSW-98).
  6. Money: `formatPriceRange` and `formatEstimateRange`, adopted in Bid, Shop and lax.art (CSW-103, CSW-104). Cards on
     `formatGbpPenceForDisplay` (CSW-105).
  7. email: shared money helpers (CSW-106), and the date length once decided (CSW-99).

### 6. Forms kit (`@auction/ui/lax` `Field`)

#### 6.1 Field size and zoom on iPhone

- **Closes:** CSW-1, CSW-2, CSW-3.
- **Fix:** Lax `fieldBox` controls (`TextInput`, `TextArea`, `NativeSelect`) and the shared `Textarea` step to 16px below
  `md` and on coarse pointers. The client control height is 44px at every width. Local `text-sm` overrides and the
  home-alerts workaround are removed.
  *Reason:* 16px is the threshold below which iOS zooms, and Shop, hosted sign-in and shadcn `Input` already do this.
- **Apps:** Bid web, LAX Shop (country select), lax.art, LAX Account. Bid admin is not affected, because staff density
  keeps its own size.
- **Visible-change risk:** Medium. Phone field text grows by 2px, and Bid desktop fields grow from 36px to 44px.
- **PRs:**
  1. `@auction/ui/lax`: the 16px step on phones for `fieldBox`, and `Textarea` set to `text-base md:text-sm` (CSW-1,
     CSW-2 kit part). Client density only.
  2. Bid web, lax.art and Account: drop the local `text-sm` overrides (the rest of CSW-2).
  3. Branding: client density control height 44px (CSW-3).

#### 6.2 Error summary and inline errors

- **Closes:** CSW-4, CSW-5, CSW-6, CSW-7, CSW-8, CSW-9, CSW-10, CSW-11, CSW-14, CSW-15, CSW-17, CSW-19.
- **Fix:** Every form with two or more fields uses lax `Field` with `ErrorSummary` (`useFormErrorSummary`) and `noValidate`.
  One-field forms use an inline error only. `MarketingFormErrorSummary` becomes a skin of the lax one, and
  `MarketingFormField` delegates to lax `FieldError`, placed below the field with its icon. Hosted CSS mirrors it.
  *Reason:* `docs/FORMS.md` already states the rule, and the lax kit already implements it.
- **Apps:** Bid web, LAX Account, LAX Shop and lax.art (summary and field skin), hosted sign-in.
- **Visible-change risk:** Medium. Errors move below the field in Shop and lax.art. Summaries appear on many forms.
- **PRs:** broken rows come first, one form per PR.
  1. Bid web: register to bid (CSW-8).
  2. Bid web: sign-up onboarding (CSW-6). The terms checkbox is wired through `FieldError` (CSW-19).
  3. Bid web: organisation details, with `noValidate`, autocomplete and "Optional" tags (CSW-7).
  4. Bid web: "Request limit increase" as a form (CSW-11).
  5. hosted-auth: a summary region, with per-field `role="alert"` removed (CSW-4).
  6. Account: the address book summary (CSW-5), and hints linked through `Field` (CSW-17).
  7. Bid web: one `TelephoneBookingForm` with a summary, and `toastFailure: false` for absentee bids (CSW-9). Dialog
     summaries (CSW-10).
  8. marketing-ui: the summary becomes a skin of the lax one, and the field delegates to `FieldError` (CSW-14, CSW-15).

#### 6.3 Money input

- **Closes:** CSW-12, CSW-13.
- **Fix:** Add one lax money `TextInput` variant with a leading £, `inputMode="decimal"` and `parsePounds`, and the
  placeholder "e.g. £5,000". Every amount field uses it.
  *Reason:* `parsePounds` already parses commas correctly in the buyer agent dialog.
- **Apps:** Bid web.
- **Visible-change risk:** Low. A £ prefix appears, and phones show the decimal keypad.
- **PRs:**
  1. `@auction/ui/lax`: the money input variant and a shared `parsePounds`.
  2. Bid web: onsite, telephone booking and register to bid on the money input (CSW-12).
  3. Bid web: placeholders and help copy (CSW-13).

#### 6.4 Optional marks, checkboxes, country and password fields, terms

- **Closes:** CSW-16, CSW-18, CSW-20, CSW-21, CSW-22.
- **Fix:** `Field` owns the "Optional" tag, and `NativeSelect` and `TextArea` set `aria-required`. Lax `Checkbox` is 20px on
  public density, and hosted CSS mirrors it. Every address country uses `NativeSelect` with `autocomplete="country"`. Add one
  lax `PasswordInput` with a 44px reveal per field. Terms are agreed once, on hosted sign-up, after the owner confirms the
  legal need.
  *Reason:* each row is the same control built several ways, and the kit version already exists or is one step away.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in.
- **Visible-change risk:** Medium. Checkboxes and password fields change look in some products.
- **PRs:**
  1. `@auction/ui/lax`: `aria-required` on `NativeSelect` and `TextArea`, and the optional marking rule (CSW-16 kit part).
     Account and Bid labels follow.
  2. Account and Bid web: the country picker as `NativeSelect` (CSW-20).
  3. `@auction/ui/lax`: `PasswordInput`, adopted by Bid activation and Account. Hosted mirrors it (CSW-21).
     The reveal is 44px wide and the field's height: 44px square on touch screens and phones (`lax-target`, like every
     lax control), and 44px × the field height (34–36px) with a mouse, which is above the WCAG 2.2 24px minimum and keeps
     password fields in line with the rest of the form. A form that wants 44px at every pointer passes `size="lg"` to all
     its fields. Owner to confirm that 44px wide is enough with a mouse.
  4. Checkbox adoption, one surface per PR (CSW-18).
  5. hosted-auth and Bid web: agree to the terms once, after the owner decides (CSW-22).

### 7. Buttons, links and touch targets (`@auction/ui`)

- **Closes:** CSW-23 †, CSW-24, CSW-25, CSW-26, CSW-27, CSW-28, CSW-29, CSW-30, CSW-31, CSW-32, CSW-33, CSW-34, CSW-35,
  CSW-36, CSW-37.
- **Fix:**
  - Use one primary button: the lax primary pointed at `--color-cta-*` on client density, with `primary` as the shared
    default variant.
  - Use one `secondaryOutline` with border and height tokens. The Shop and Account wrappers retire.
  - Disabled buttons use the `--color-disabled-*` tokens, with no opacity.
  - Pending buttons use `LoadingButton` everywhere, with `aria-busy`.
  - Move Bid's global outline focus rule into shared CSS, so the shared Button uses `FOCUS_RING`.
  - Links use `TextLink`. Shop keeps its aubergine through the token.
  - Use a 4px underline offset, `min-h-11` targets on coarse pointers, and a `link` variant that keeps a 44px minimum.

  *Reason:* the lax kit already holds each of these, and the rows are local copies.
- **Accent rule:** the CTA token keeps teal in Account and ink in Bid, Shop and lax.art. Shop's aubergine is used only for
  its links, as already recorded.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account, hosted sign-in.
- **Visible-change risk:** High. Primary and secondary buttons and focus rings change subtly in every client product.
  Screenshot every product before merging.
- **PRs:**
  1. Shop: "Resume payment" and the crash page buttons on `ShopCommerceButton` with loading (CSW-27). This goes first because
     it is a broken row.
  2. Bid web: task page primary at `size="lg"`, with no `font-headline` (CSW-25).
  3. `@auction/ui`: the Button default variant `primary` (CSW-24). Then lax primary on cta tokens, after the check on test
     (CSW-23).
  4. `@auction/ui`: one `secondaryOutline`, then retire the Shop and Account wrappers, one product per PR (CSW-26).
  5. Shop, hosted-auth and marketing-ui: disabled tokens with no opacity (CSW-28). Pending state through `LoadingButton`
     (CSW-29).
  6. Shared CSS: one outline focus rule imported by every product, and the per-product ring classes deleted (CSW-30). The
     missing focus styles are fixed (CSW-31).
  7. Shop and lax.art: links through `TextLink` and `MARKETING_PROSE_LINK` (CSW-32). Underlines are always shown (CSW-33).
     One underline offset (CSW-34).
  8. Targets: back link and breadcrumb (CSW-35), Shop remove (CSW-36), the small buttons and the `link` variant minimum
     (CSW-37).

### 8. Overlays, lists and other shared components

- **Closes:** CSW-68, CSW-69, CSW-70, CSW-71, CSW-72, CSW-73 †, CSW-75, CSW-76, CSW-77, CSW-78, CSW-79, CSW-82 †, CSW-84,
  CSW-87 †, CSW-88, CSW-89 †, CSW-94.
- **Fix:** Use two public overlay primitives: `MarketingSideSheet` for task panels and lax `Dialog` for confirmations. The
  default close is 44px, titles are in sentence case, and the lax dialog handle either swipes or goes.
  Use the kit `StatusBadge` as the single client status chip, with its on-image treatment as the one media badge variant. Bid
  uses `MarketingHeartToggle`. Add one cursor pager with "Showing n of m". lax.art search uses `MarketingSubNav`, and Account
  uses `TabNav`.
  Add one phone-table pattern and one skeleton. Scroll wrappers are focusable and labelled. Fix the local overflow and alt
  text one by one.
  *Reason:* the marketing and lax kits already contain the preferred component for each row, and the design system names
  most of them.
- **Apps:** Bid web, LAX Shop, lax.art, LAX Account.
- **Visible-change risk:** Medium. Several overlays change from centred to sheet, or the other way. Status chips change on
  Bid and Account.
- **PRs:**
  1. lax.art: long email wraps in the account header (CSW-87). This goes first because it is a broken row.
  2. `@auction/ui`: dialog close at 44px (CSW-70). The table wrapper is focusable, and Bid's table copy is deleted (CSW-84).
  3. Shop: framing and basket sheets on `MarketingSideSheet` (CSW-72).
  4. Bid web and Account: mixed dialog kits moved to lax `Dialog` and `FilterSheet` (CSW-69). Then the rest of CSW-68,
     overlay by overlay.
  5. marketing-ui: sheet titles in sentence case, and the doc fixed (CSW-71). The lax dialog handle decision (CSW-73).
  6. Account first, then Bid: one public status chip (CSW-75). Shop: the media badge (CSW-76).
  7. Bid web: `MarketingHeartToggle` (CSW-77). Specialist alt text (CSW-94).
  8. marketing-ui: the cursor pager, adopted by Shop and lax.art (CSW-78). Tabs (CSW-79).
  9. Guidance and products: the phone-table pattern, Bid alert settings `overflow-x-auto`, and one skeleton (CSW-82).
  10. Shop: full-bleed bands without `100vw` (CSW-88). lax.art: the thumbnail strip brings the active thumb into view,
      respecting reduced motion and leaving Lenis untouched (CSW-89).

## Proposed PR order across groups

Each PR ships on its own. Within a wave, PRs can go in any order. A later wave assumes only the earlier waves' kit PRs, not
their adoption PRs.

1. **Wave 0: broken rows with small local fixes.** These need no kit work:
   - Bid web:
     - Manifest and alt text (2.1 PRs 1–2).
     - Contrast and undefined tokens (3.1 PRs 1–2).
     - Price slider (5.2 PR 1).
     - Register to bid, onboarding and org details (6.2 PRs 1–3).
     - Limit increase (6.2 PR 4).
     - Export failures (4.3 PR 1).
     - Toast offset (4.5 PR 1).
     - Crash page landmark (part of 4.1 PR 3).
   - Shop: "Resume payment" (7 PR 1).
   - lax.art: long email (8 PR 1).
   - LAX Admin:
     - Form dialog fork (1.2 PR 1).
     - Root error and global error (1.3 PR 2).
   - Bid admin: Undo and durations (1.2 PR 2).
   - Viewers (4.6 PRs 1–2).
2. **Wave 1: staff kit.** The kit-only PRs in 1.1–1.8 (each "staff-ui:" PR). Then the step-up adoption (1.1 PRs 2–3) and the
   rest of 1.2.
3. **Wave 2: shared shell and branding helpers.** 2.2 PR 1, 2.3 PR 4, 2.4 PRs 1 and 3, 2.5 PR 1, 4.1 PR 1, 4.4 PR 1. Then
   the adoption PRs, one app at a time.
4. **Wave 3: tokens.** 3.2 PR 1 → 3.2 per-app aliases → 3.4 PRs 1–4 → 3.3 (Bid case and weight last, since it has the
   largest visible change) → 4.6 PRs 3–4 (shared placeholder).
5. **Wave 4: states and words.** The rest of 4.x, 5.1 and 5.2.
6. **Wave 5: kit components.** 6.1, 6.3, 6.4, 7 and 8, starting with each group's kit PR.
7. **Owner-gated PRs**, ready to start as soon as each decision lands:
   - IDS-3 (gallery mentions).
   - IDS-17 (family names).
   - IDS-39 (Account legal documents).
   - IDS-42 (company number).
   - IDS-11 (installable Shop and lax.art).
   - STF-18 (minimum filter set).
   - STF-36 (nav groups).
   - STF-62 (typed-confirm list).
   - CSW-22 (terms once).
   - CSW-99 (email date length).
   - CSW-114 (lone email label).

## Verify on test

### Needs a signed-in check on test

These rows depend on a signed-in session: client, workspace, Account or staff. Each must be confirmed on test before the
PR that closes it is opened. If the check shows the row is not real, it is closed with a note.

| ID | Sign in as | What to check |
|---|---|---|
| IDS-4 | A new Bid client | Verify email: the notice wording. A Bid invitation email: the platform name. |
| IDS-25 | A Bid personal client | Whether the personal client area shows a phone bottom tab bar. |
| TCM-27 | Bid admin staff | The QR analytics chart in dark mode: navy line contrast and tooltip. |
| CSW-42 | A LAX Account user | Portfolio and Selling: feedback while waiting on the Bid and Shop APIs. |
| CSW-60 | A Bid client and an Account user, with the session left to expire | What hosted sign-in shows after `session_expired=1`. |
| CSW-65 | A Bid organisation client, on iPhone | Workspace toasts against the 64px bottom tab bar. |
| CSW-81 | A Shop customer with an order, and an Account user with works | Shop order thumbnails without an image. Account work thumbnail when the URL fails. |
| CSW-82 | A Shop customer, an Account seller, a Bid client | The Shop order table semantics in Safari. Account tables at 375px. Bid alert settings with three channels. |
| CSW-87 | A lax.art user with a long email | The account header at 375px. |
| CSW-97 | A Bid client with a private sale and a telephone bid | "Pay by" and "Requested" times with the browser set to a non-London zone. |
| STF-4 | LAX Admin staff | The re-auth path (`/api/auth/login?returnTo=`) against Bid's hosted re-auth. |
| STF-9 | LAX Admin staff, with the Bid session API down | What the crash looks like. |
| STF-27 | Bid admin finance staff | Accounting queue: a search or Company filter that matches nothing. |
| STF-30 | Staff in both admins, on a 768–1023px tablet | Wide lists: whether the identifier column scrolls away. |
| STF-33 | Bid admin staff impersonating a client | The banner against the sticky top bar and sidebar, and at 375px. |
| STF-34 | Bid admin staff, on a phone | The active-nav bar colour in the drawer. |
| STF-39 | A Bid user with no staff roles | Whether the account menu shows "No staff role". |
| STF-53 | Bid admin compliance staff, and LAX Admin staff | Source of funds evidence labels and alt text. Order and lead status fallbacks. |
| STF-70 | A LAX Admin view-only user | The artwork editor: which sections show values and which show disabled fields. The merchandise editor's Notice. (New, from re-verification.) |
| STF-72 | Bid admin staff with each role | Any action shown that the server then refuses. |
| STF-73 | Staff in both admins without a permission | The 403 wording in each. |
| STF-75 | LAX Admin staff, at 375px | The editorial block editor and imports. |
| STF-76 | A Bid client | Workspace lists against R1–R6: Cmd-click, Back and scroll restore. |

### Needs a browser check, no sign-in

| ID | What to check |
|---|---|
| IDS-2 | Whether the text tagline fallback ever renders (`imageSrc=""`). |
| IDS-27 | The Shop and lax.art `openGraph` merge: whether `siteName` is dropped on detail pages. |
| IDS-29 | iOS home-screen icon on a black tile, with transparent RGBA `apple-touch-icon`. |
| IDS-32, CSW-40 | Bid and Shop crash pages: whether they render unstyled. |
| TCM-24 | Reduced motion on Bid, Shop and lax.art overlays and kit spinners. |
| CSW-23 | Primary button colour and label on Bid, Shop, lax.art and Account. |
| CSW-43 | Shop merchandise error and loading, with the flag on. |
| CSW-44 | `curl -I` on an unknown Shop artist slug: 200 or 404. |
| CSW-59 | The installed Bid app opened offline. The worker is registered by `PushBootstrap` for signed-in people only, so check signed in; a signed-out install still gets the browser error until a follow-up registers the worker for installed (`display-mode: standalone`) sessions. |
| CSW-73 | The lax dialog handle on a phone. |
| CSW-85 | The Bid cookie banner at 375px. |
| CSW-89 | The lax.art thumbnail strip at 375px. |
| NEW-1 to NEW-4 | Open a lot gallery viewer, the lot quick look and a saleroom day gallery photo. Check them in light and dark, on a throttled network and with a broken image URL. Lot pages are served to signed-out visitors since #1556. |

## Out of scope

As in the audits, this plan does not cover the items already known:

- The staff top bar has no LAX mark.

Fixed outside this plan (see `docs/ui/favicons.md`): LAX Admin favicons redirecting to sign-in,
LAX Account having no `public/favicons`, and `/favicon.ico` returning 404 on every host.

No row in this plan changes the lax.art logo or the Lenis configuration.
