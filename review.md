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
