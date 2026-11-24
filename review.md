Verdict: FIX FIRST

# Review of PR #1690: Zoho catalogue master 4b, staff kit for Zoho-owned values

Reviewed head `6508dcaf` (feat/zoho-catalogue-4b-staff-kit), one commit behind `origin/main` (`3b8aa2a9`, an unrelated apps/web change; merges cleanly).
Checked against `docs/design/zoho-catalogue-master.md` 3.2, 3.3, section 8 row 4, 10.4, and `docs/design/staff-design-standard.md`.

Overall the kit half of PR 4 is well put together. `OpenInZohoButton` and its four states, `FromZohoSection`, `HoldCard`, and the moves of `ConflictCard` / `CatalogueChanges` into `packages/staff-ui` match 3.2. The five "Edit in Zoho" labels are gone, and PRM-5 records the pair. Two small issues should be fixed before merge: one is misleading HoldCard copy, the other is duplication the owner rules forbid. Everything else is a nit or belongs to the adoption PR.

## Findings

1. **HoldCard tells staff to change Zoho even when the hold waits on LAX (must fix).**
   `packages/staff-ui/src/display/hold-card.tsx:104-108` always says "Zoho has a change LAX can't apply. Change it in Zoho and the hold clears by itself." For a hold with `waitsFor` set to `basket_closed`, `original_in_register` or `reservation_done`, the row underneath says "Clears by itself when the basket closes." So the card gives two instructions that contradict each other. Staff are sent to Zoho to change a value that is already correct. Seen in the screenshot of the single `Frame_Options` / `basket_closed` hold. Design 3.2 says a hold that depends on LAX state "says so". The owner's rule is that staff UX must be easy.
   Fix: choose the intro from the `waitsFor` values:
   - all `zoho_edit`: keep the current sentence.
   - none `zoho_edit`: "LAX is waiting for its own state to change; nothing to do in Zoho."
   - mixed: "Change the Zoho values marked below; the rest clear by themselves."
   Add a unit test for an LAX-only hold and a mixed hold.

2. **Duplicated constants and helpers between the kit and LAX Admin (must fix, owner rule "no duplication").**
   - `KEEP_LAX_LABEL`, `ACCEPT_ZOHO_LABEL` and the `ConflictDecision` type are now defined twice:
     - `packages/staff-ui/src/display/conflict-card.tsx:9-12`
     - `apps/shop-admin/src/server/domain/zoho-register.vm.ts:647-650`
     The shop-admin wrapper imports `ConflictDecision` from the vm and passes `setDeciding` to the kit's `onChoose`. It only type-checks because both unions happen to match. The confirm dialog's labels (`zoho-register.vm.ts:677,684`) and the card's buttons can now drift apart.
   - `joinLabels` in `packages/staff-ui/src/display/catalogue-changes.tsx:28` is a copy of `joinFields` in `apps/shop-admin/src/server/domain/zoho-link.vm.ts:89`, which is still used at line 124.
   Fix: have `zoho-register.vm.ts` import or re-export the labels and the type from `@auction/staff-ui`, which owns them now. Then do one of these:
   - export the join helper from the kit and use it in `zoho-link.vm.ts`, or
   - keep the join helper in one place only.

3. **`ZohoOwnedDetails` passes a URL as the Zoho record id, so the "no address" state can't happen there (should fix).**
   `apps/shop-admin/src/components/artworks/zoho-owned-details.tsx:57` calls `openInZohoState({ recordId: zohoUrl, href: zohoUrl })`. Suppose a linked artwork has no URL, because `ZOHO_CRM_RECORD_URL_TEMPLATE` is unset. The section then shows neither the button nor the "Zoho record id + Copy" fallback that PRM-5 and design 3.2 require. It also doesn't say "Not in Zoho yet". The artwork editor's "Not ready to publish" notice (`artwork-editor.client.tsx:1283`) has the same gap.
   Fix: pass the Zoho Product id through as `recordId`. The From Zoho record page (`from-zoho-record.client.tsx:223`) already does this correctly.

4. **The Playwright part of design row 4 is not covered yet (note, not blocking for a kit-only PR).**
   Section 8 row 4 asks for Playwright to cover:
   - read-only fields,
   - the button and its three states,
   - HoldCard with several reasons and no accept button,
   - light, dark and 375px.
   This PR has unit tests (`zoho-kit.test.tsx`, which covers every state) and uncommitted screenshots. That is acceptable for 4b only if the adoption PR adds the specs. Please name this in the adoption PR's checklist so it isn't lost. These items are also deferred to the adoption PR, and none of them is in this diff:
   - "Held for the collector" / "Transferred to the collector"
   - `managed_in_zoho` refusals
   - holds shown in Zoho (`LAX_Sync_State` / `LAX_Sync_Issue`)
   - ED `##/TOTAL` labels (`ED 007/120` above 99)
   - QR labels (stock number only, or `<SKU> | ED ##/TOTAL`, never a URL)

5. **Nit: the design says to reuse `StaffButtonLink`.** Design 3.2 says Open in Zoho is "the existing secondary `StaffButtonLink`". `open-in-zoho.tsx:92-104` uses `StaffButton asChild` with a raw `<a>` instead. It renders the same and is fine for an external link, but either use `StaffButtonLink` or note the deviation in PRM-5.

6. **Nit: the loading state isn't announced well.** `open-in-zoho.tsx:76-87` puts `aria-busy` on a disabled `<button>`. Screen readers read "Open in Zoho, dimmed" with no sign that it is loading. Consider visually hidden text ("loading") or using `StaffButton`'s own `loading` prop, if that keeps the full size.

7. **Nit: rows with a second line show two warning icons.** In `IssueList` rows that have a `detail` (`issue-list.tsx:78-102`), the warning tone icon sits beside a `StatusBadge` that has its own warning icon. Visible in the HoldCard screenshots. Dropping the badge icon, or the row icon, in detail rows would reduce noise.

8. **Nit: HoldCard shows only the oldest hold time.** Design 3.2 asks for "the time the hold opened". With several reasons, only the oldest `openedAt` is shown, and `HoldReason.openedAt` is otherwise unused. A per-row `RelativeTime` in `Values` would match 3.3, which says there is one hold per field and reason. The oldest time is also picked by comparing strings (`hold-card.tsx:91-94`). That is only safe while every timestamp is UTC `Z` ISO, so either document that or compare `Date` values.

9. **Nit, carried over from before:** `CatalogueChanges.update` (`catalogue-changes.tsx:113-119`) never resets `saving` if `onUpdate` rejects instead of resolving, so the button spins for ever. The old shop-admin code had the same problem. A `try/finally` fixes it.

## Verification (run by the reviewer on the PR head)

- **Unit tests:**
  - `vitest run --maxWorkers=2` in `packages/staff-ui`: 98 files, 845 passed.
  - `packages/artwork-register-contracts`: 30 files, 702 passed.
  - `apps/shop-admin` (`src/components/from-zoho`, `src/components/artworks`, `src/server/domain/zoho*`): 28 files, 417 passed.
  - `apps/web` `settlement-follow-up.vm.test.ts`: 6 passed.
- **Type check:** `tsc --noEmit` passes for `packages/staff-ui` and `apps/shop-admin`.
- **Build:** `turbo build --filter=@auction/shop-admin` passes, including its dependencies.
- **Lint:**
  - `biome check` on all 21 changed files: clean.
  - All of these exit 0: `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `deps`, `layers`, `web-guardrails`, `lib-admin-boundaries`, `staff-legacy-shell`, `web-barrel-imports`, `datetime`, `staff-route-composition`, `staff-list-template`, `test-mocks`, `client-copy`, `brand-name`, `compositor`.
- **Screenshots:** a local Vite harness using the shop-admin theme stack (Montserrat / Outfit, `@auction/staff-ui/theme.css`) rendered every new component and state, in light and dark, at 1280px and 375px:
  - `OpenInZohoButton`: ready, loading, no_link, not_in_zoho.
  - `FromZohoSection`: ready, and "Not in Zoho yet".
  - `HoldCard`: 3 reasons; 1 reason while loading; 1 reason with no_link.
  - `ConflictCard`: both values; LAX-only with the reason line.
  - `CatalogueChanges`: draft, published with a note, and the error state.

  Results:
  - No horizontal scroll at 375px.
  - No console errors from the components.
  - axe (WCAG 2 A/AA) found no component violations. The only hits were the harness page's own `<title>` and `lang`.
  - Keyboard: Tab reaches "Open in Zoho (opens in a new tab)" and the tooltip "Opens the record in Zoho CRM (needs a Zoho login)" appears on focus.
  - HoldCard has no accept or keep button.
  - Dates come from the kit's `RelativeTime` / `StaffDate`, which use `@auction/datetime`.
  - The established design is kept. Monospace is used only for the record id, which PRD-4 allows.
- **Open PRs:**
  - #1691 also touches `packages/shop-contracts/src/admin-artwork-register.ts`, in different hunks; `git merge-tree` shows it merges cleanly with #1690.
  - #1692 merges cleanly with #1690.
  - #1689 already conflicts with `origin/main` (`packages/db/drizzle/0413_rollback.sql`, `meta/_journal.json`). #1690 does not cause or change that.
  - None of the three adds "Edit in Zoho", nor its own `ConflictCard`, `CatalogueChanges` or `HoldCard`.

## Fixes after review

Branch `feat/zoho-catalogue-4b-staff-kit`, now at `9ece0108`. `origin/main` was merged in first (`0fb4f12b`), with no conflicts.

Note on commit order: `a88a19c2` (finding 2) builds only together with `7331a753`. The kit index already exports names that the next commit adds. Review the two as one.

1. **Must fix: HoldCard told staff to change Zoho when the hold waits on LAX.** Fixed in `7331a753`.
   - The first line now comes from `holdCardIntro(holds)`:
     - all `zoho_edit`: the old sentence ("Change it/them in Zoho and the hold clears by itself").
     - none `zoho_edit`: "LAX is waiting for its own state to change; nothing to do in Zoho."
     - mixed: "Change the Zoho values marked below; the rest clear by themselves."
   - Every row now says what clears it. `HOLD_CLEARS_BY.zoho_edit` is "Change this in Zoho.", which is the mark the mixed sentence refers to.
   - PRM-5 in `staff-design-standard.md` says so (`9ece0108`).
   - Tests (`zoho-kit.test.tsx`):
     - "sends staff to Zoho only when every hold waits for a Zoho edit".
     - "says there is nothing to do in Zoho for a hold that waits on LAX".
     - "marks the Zoho values to change when the holds are mixed".
2. **Must fix: duplicated constants and helpers.** Fixed in `a88a19c2`.
   - `KEEP_LAX_LABEL`, `ACCEPT_ZOHO_LABEL`, `ConflictDecision` and `joinLabels` now live once, in `packages/staff-ui/src/display/zoho-kit-copy.ts`. That module has no `"use client"`, so server view models can import plain values from it.
   - `ConflictCard`, `CatalogueChanges` and the kit index use that module.
   - `zoho-register.vm.ts` imports the labels and the type from `@auction/staff-ui` and re-exports them. `RESOLUTION_LABEL` is now `satisfies Record<ConflictDecision, string>`, so the two can't drift.
   - The shop-admin `conflict-card.client.tsx` takes `ConflictDecision` from the kit.
   - `zoho-link.vm.ts` drops `joinFields` and uses `joinLabels`.
   - Tests:
     - kit "the kit's shared words …" covers the labels and every `joinLabels` case.
     - `zoho-link.vm.test.ts` "names the changed fields with the kit's one join helper".
     - The `satisfies` check is enforced by `tsc`.
3. **Should fix: `ZohoOwnedDetails` passed a URL as the record id.** Fixed in `81b74a65`.
   - `ZohoOwnedDetails` takes `zohoRecordId`, and the editor passes `zohoLink.zohoProductId`.
   - The "Not ready to publish" notice now builds its button with `openInZohoState({ recordId: zohoLink.zohoProductId, href: zohoUrl })`. So with no CRM address it shows the record id and Copy instead of nothing.
   - Tests: new `zoho-owned-details.client.test.tsx`, covering "opens the linked Zoho Product …" and "shows the Zoho record id with Copy when there is no CRM address …".
4. **Playwright for design row 4.** No change here, as agreed for a kit-only PR. These items are carried to the adoption PR's checklist:
   - Playwright for read-only fields, the button and its states, HoldCard with several reasons and no accept button, light/dark/375px.
   - Held / Transferred to the collector.
   - `managed_in_zoho` refusals.
   - Holds shown in Zoho.
   - ED `##/TOTAL` labels.
   - QR labels that are never a URL.
5. **Nit: use `StaffButtonLink`.** Fixed in `7331a753`. Open in Zoho is now the secondary `StaffButtonLink` with `target="_blank"`, and PRM-5 names it.
   - Test: "opens the Zoho record in a new tab" now checks that the link itself is the button, with the accessible name "Open in Zoho (opens in a new tab)".
6. **Nit: the loading state wasn't announced.** Fixed in `7331a753`.
   - The loading state is now `StaffButton`'s own `loading`: a spinner in place of the icon at the same width, `aria-busy`, and presses ignored.
   - Hidden text " (loading)" is added, so it reads "Open in Zoho (loading)".
   - Test: "is drawn busy at full size while the link loads, and says it is loading".
7. **Nit: two warning icons in detail rows.** Fixed in `7331a753`. In `IssueList` rows with a `detail`, the tag badge uses `shape="dot"`, so the row's icon is the only warning icon.
   - Test: "IssueList rows with a second line draw one warning icon".
8. **Nit: only the oldest hold time was shown, picked by comparing strings.** Fixed in `7331a753`.
   - Each row shows "Opened <RelativeTime>".
   - The header's "Held since" uses `oldestOpenedAt`, which compares instants, so it handles any offset.
   - Test: "shows when each hold opened, and finds the oldest by instant, not by text", with a `+01:00` timestamp that sorts wrong as text.
9. **Nit: `CatalogueChanges.update` spun for ever on a rejection.** Fixed in `7331a753`.
   - `try/catch/finally` resets `saving`. A thrown update shows `UPDATE_FAILED_MESSAGE` ("The update did not finish. Nothing was changed. Try again.") beside the difference, with Try again, which follows the form errors rule.
   - Test: "stops spinning and keeps the difference when an update throws".

All 7 new kit tests fail on the PR head and pass with the fixes.

### Gates run after the fixes

- Tests, with `--maxWorkers=2`:
  - `packages/staff-ui`: 98 files, 852 passed.
  - `apps/shop-admin` (`src/components/from-zoho`, `src/components/artworks`, `src/server/domain`): 77 files, 1017 passed.
  - `packages/artwork-register-contracts`: 702 passed.
  - `apps/web` `settlement-follow-up.vm`: 6 passed.
- `turbo build` for shop-admin, staff-ui and web (38/38), then `turbo typecheck` for the same plus contracts (39/39).
- `biome check .`: clean (the same 3 existing `staff-ui` warnings).
- All of these pass: `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `deps`, `layers`, `web-guardrails`, `lib-admin-boundaries`, `staff-legacy-shell`, `web-barrel-imports`, `datetime`, `staff-route-composition`, `staff-list-template`, `test-mocks`, `client-copy`, `brand-name`, `compositor`.
- **Screenshots (not committed):** a local Vite harness with shop-admin's `globals.css` (Montserrat / Outfit, the staff theme) and `staffThemeHtmlAttributes` for light and dark, at 1280px and 375px. It rendered:
  - Open in Zoho: ready, loading, no address.
  - HoldCard: mixed with 3 reasons, LAX-only, Zoho-only while the link loads, and with no address.
  - The IssueList detail row.
  - CatalogueChanges after an update threw.
  - ConflictCard.
  - ZohoOwnedDetails with and without a CRM address.

  Results:
  - No console errors, and no horizontal scroll at 375px.
  - The fonts resolve to Outfit / Montserrat.
  - HoldCard has no accept or keep button.
  - The no-address ZohoOwnedDetails shows "Zoho record 5725767000001" with Copy.
  - The established design is unchanged apart from the fixes above.
- Nothing was run against a real Zoho org.

## Final recheck (head 9ece0108)
Verdict: FIX FIRST

The code is ready to ship. The only blocker is CI: on head `9ece0108`, `api vitest (2/2)` failed, which turns `ci-result` red. In that job all 394 files and 3514 tests passed. The job then failed on an unhandled Postgres `57P01` error ("terminating connection due to administrator command") from an integration database being torn down. In `apps/api` this PR changes only a comment in `env.ts`, so the failure isn't caused by this PR, but CI still isn't green. Rerun `api vitest (2/2)` and ship once it's green. No code change is needed.

Everything else on CI is green: web vitest 1-8, shop-api vitest 1-4, api vitest 1/2, build, test, the shop-v1 smoke jobs, the role and identity contract checks, and the Web, Account and Art browser gates.

### Blocking items from the review, rechecked on `9ece0108`

1. **HoldCard, finding 1: fixed.**
   - `holdCardIntro` picks one of three sentences.
   - Each row says what clears it: `HOLD_CLEARS_BY`, with `zoho_edit` reading "Change this in Zoho.".
   - Seen rendered:
     - mixed: "Change the Zoho values marked below; the rest clear by themselves."
     - LAX-only: "LAX is waiting for its own state to change; nothing to do in Zoho."
     - Zoho-only: "Zoho has 2 changes LAX can't apply…".
   - With several reasons there is one row per reason, tagged with the field, showing In Zoho / LAX keeps / what clears it / Opened <time>.
   - There is no accept or keep button in any state.
   - `holds=[]` draws nothing.
2. **Duplication, finding 2: fixed.**
   - `KEEP_LAX_LABEL`, `ACCEPT_ZOHO_LABEL`, `ConflictDecision` and `joinLabels` are defined once, in `packages/staff-ui/src/display/zoho-kit-copy.ts`, which has no `"use client"`.
   - `zoho-register.vm.ts` re-exports them from the kit.
   - `RESOLUTION_LABEL` is `satisfies Record<ConflictDecision, string>`.
   - `joinFields` is gone; `zoho-link.vm.ts` uses `joinLabels`.
   - No other copy remains in the diff.
3. **Record id, finding 3: fixed.**
   - `ZohoOwnedDetails` and the "Not ready to publish" notice both pass `zohoLink.zohoProductId` as `recordId`.
   - Seen rendered with no CRM address: "Zoho record 5725767000001" plus Copy, where nothing used to show.
4. **Nits 5-9: fixed** as the fixes section says:
   - `StaffButtonLink`.
   - The loading state is `StaffButton loading` and reads "Open in Zoho (loading)".
   - Detail rows draw one warning icon.
   - Each row shows when it opened; the oldest hold is found by instant.
   - `CatalogueChanges` uses `try/finally` and shows the "Try again" error.
5. **Deferred to the adoption PR, not in this diff:** ED `##/TOTAL` labels, QR labels (never a URL), `managed_in_zoho` refusals, Held / Transferred to the collector, and the Playwright specs for design row 4. Nothing in this diff touches ED or QR labels, so there is nothing here to regress.
   Those items must be in the adoption PR's checklist; the PR body lists them.

### Gates run by the reviewer on `9ece0108`

- **Tests (`vitest run --maxWorkers=2`):**
  - `packages/staff-ui`: 98 files, 852 passed.
  - `packages/artwork-register-contracts`: 30 files, 702 passed.
  - `apps/shop-admin` (`src/components/from-zoho`, `src/components/artworks`, `src/server/domain`): 77 files, 1017 passed.
  - `apps/web` `settlement-follow-up.vm`: 6 passed.
- **tsc `--noEmit`:** clean for `staff-ui`, `shop-admin` and `artwork-register-contracts`.
- **Build:** `turbo build --filter=@auction/shop-admin` ran 15/15 tasks successfully.
- **Lint:**
  - `biome check` on the 26 changed TS/TSX files: clean.
  - All of these exit 0: `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `deps`, `layers`, `web-guardrails`, `web-hop-links`, `lib-admin-boundaries`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `staff-route-composition`, `staff-list-template`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`.
- **Merge:** `git merge-tree` against `origin/main` (`3b8aa2a9`) is clean.

### Screenshots and accessibility (reviewer's own harness, not committed)

**Setup:** a Vite page using shop-admin's `globals.css` (the staff theme, Montserrat / Outfit from `packages/branding/fonts`) and `staffThemeHtmlAttributes` for light and dark, captured at 1280px and 375px. Each scene below was captured in light, dark, 1280px and 375px, which makes 40 screenshots:

- `OpenInZohoButton`: ready, loading, no_link, not_in_zoho.
- `FromZohoSection`: in all four states.
- `HoldCard`:
  - mixed, with 3 reasons;
  - LAX-only;
  - Zoho-only while the link loads;
  - two Zoho reasons with no address;
  - empty.
- `ConflictCard`:
  - both choices;
  - LAX-only, with the reason line;
  - a viewer without permission.
- `CatalogueChangeView`: draft, saving, published with a note, and the update-failed error.
- `ZohoOwnedDetails`: with and without a CRM address.

**Results:**
- No horizontal scroll at 375px in any scene.
- No component console errors. The only error was a favicon 404 from the harness page.
- axe (WCAG 2 A/AA, 2.1 AA) on `main`: 0 violations in every scene, in both themes.
- Tabbing reaches "Open in Zoho (opens in a new tab)" with `target=_blank`, and the tooltip "Opens the record in Zoho CRM (needs a Zoho login)" shows on focus.
- Zoho-owned values are read-only `SourcedField`s marked "From Zoho" (lock icon). Empty ones say "Not in Zoho yet".
- **Brand and fonts:**
  - The only typefaces are Outfit / Montserrat, plus the system monospace for the Zoho record id, which PRD-4 allows.
  - There is one LAX identity, built from staff tokens.
  - The diff adds no navy, no Bid colours, no raw hex and no arbitrary font.
  - The established design is unchanged.
- **Staff UX:** each HoldCard row says plainly what to do or that nothing is needed.

**Non-blocking nits:**
- The mixed sentence says "marked below", but the mark is a muted "Change this in Zoho." line in the same style as the other details. Giving it the `text-staff-fg` weight would make the marked rows easier to spot.
- The no-address state in `FromZohoSection` wraps its description to three lines at 375px. It's readable.
