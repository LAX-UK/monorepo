Verdict: SHIP

# Review: PR #1618, Bid admin lot and sale pages show their ID beside the title, copyable in one click (STF-56)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 1.5 (Records), PR 6: "Bid admin: `reference` on lot and sale (the rest of STF-56)".
- Audit row: STF-56 (`staff-admins.md:101`), the Bid half: "Bid lot and sale pages have no way to copy the ID at all." The kit half (`DetailPage` `reference`) is already on `main` (#1610).
- Head reviewed: `2841fea9` on `fix/bid-admin-lot-sale-reference`. Base `main` @ `94d7865b`. The branch's parent is `58fb1d22`, so it is one PR behind `main` (#1614, staff-ui only). Neither file it touches changed on `main`.
- Reviewed independently: I ran the gates myself and took my own screenshots. Nothing on the PR branch was changed.

## Findings

1. **Verified: scope matches plan PR 1.5.6 exactly.** There are 4 files and 22 added lines:
   - `apps/web/src/components/admin/lot-detail/lot-detail-shell.tsx:263` adds `reference={{ value: lotId, label: "Lot ID" }}`.
   - `apps/web/src/components/admin/sale-detail/sale-detail-shell.tsx:288` adds `reference={{ value: saleId, label: "Sale ID" }}`.
   - One test was added to each shell's test file.
   - There is no local copy UI and no new styling. The app passes data, and the kit's `DetailPage` → `PageHeader` → `CopyableId face="interface"` (`packages/staff-ui/src/templates/detail-page.tsx:139-145`) draws it. This is the same component and prop the plan names for the LAX record pages (1.5.2 and 1.5.3), so the two admins will match once those land. No LAX page passes `reference` yet, so there is nothing else to compare against.
   - The value is right. `lotId` and `saleId` are the route `[id]`, which the API checks as `z.string().uuid()` (`packages/validators/src/lot/create-update.ts:44`, `sale/list-query.ts:46`). A page only renders after `loadAdminLotDetail(id)` succeeds, so the copied text is the record's real UUID.

2. **Not blocking: the admin lot-detail visual baseline is now stale.**
   - `apps/web/e2e/__snapshots__/admin-pages-visual.spec.ts/admin-lot-detail-desktop-light.png` captures `main`, and the lot header now carries a 36-character ID and a button, about 280×24px. The gate's limit is `maxDiffPixelRatio: 0.01` (`admin-pages-visual.spec.ts:77`), and this diff will likely exceed it.
   - `@visual` is not part of the PR browser gates (`run-pr-browser-gates.mjs:44` greps `@smoke|@roles|@public-a11y`). It runs only from the manual `visual-baselines.yml` workflow, so CI is green and nothing fails today.
   - The PR body flags this. Please run the `visual-baselines` workflow and commit the new lot baseline, either in this PR or right after it. Otherwise the next person to run `@visual` gets an unrelated failure. There is no `admin-sale-detail` case, so only the lot baseline is affected.

3. **Not blocking (a plan gap, not this PR): STF-56 is still not fully closed in Bid after this PR.** The audit row's evidence also names Bid `people-detail-shell.tsx` and `enquiry-view.tsx`. Both still put "Copy user ID" and "Copy reference" in the `…` menu, confirmed by a toast:
   - people: `apps/web/src/components/admin/people-detail-shell.tsx:69-74,126-131`
   - enquiry: `apps/web/src/components/admin/enquiries/enquiry-view.tsx:250-255`

   No PR in plan group 1.5 moves them to `reference`, even though 1.5.6 calls itself "the rest of STF-56". The PR is right to stay within its plan PR. The plan or audit tracker should either add "Bid people and enquiry: `reference`" or record why they keep the menu item.

4. **Nit: "Lot ID" sits next to "Lot 12".** The header now shows both the UUID (labelled only by the button name, "Copy lot ID") and the meta item "Lot 12" (`lot-detail-shell.tsx:282`). A sighted user sees an unlabelled UUID beside the title and a "Lot" number under it. That is the kit's intended design (PRD-4: the value beside the title, no visible label), so I am not asking for a change. Worth a look if staff ask which one to quote.

5. **Verified: accessibility, measured in the harness (see 7).**
   - **Accessible name:** "Copy lot ID" and "Copy sale ID". The name stays the same in every state.
   - **Live region:** a polite `<output aria-live>` says "Lot ID copied" or "Sale ID copied", and "Could not copy lot ID" or "Could not copy sale ID" on failure. The clipboard received exactly `3f6c2a9e-8b1d-4e57-a0c4-9d2b7e1f5a63` and `a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d`.
   - **Keyboard:** the button is reached by Tab (3rd stop at 1280, 2nd or 3rd at 375). `:focus-visible` gives a 2px solid outline:
     - light: #181a1a on #f7f7f6, 16.3:1
     - dark: #ededeb on #111313, 15.9:1
   - **Target size:** 24×24px with a 14px icon. That meets WCAG 2.2 AA 2.5.8 (24px minimum), and it is the kit's `icon-xs` size used everywhere `CopyableId` appears.
   - **ID text:** Outfit 13px, `tabular-nums`, `user-select: auto`, and the full value stays in the DOM. This is the kit's "interface" face for references beside a title.
     - text contrast: #5b5e5e on #f7f7f6 is 6.11:1 (light); #a4a7a7 on #111313 is 7.69:1 (dark)
     - icon contrast: #666969 is 5.17:1 (light); #8c8f8f is 5.72:1 (dark)
     - failure icon: #b42318 is 6.13:1 (light); #ef6a5e is 6.12:1 (dark)
   - **Heading:** the title is still the page's only `h1`, and the ID is not part of its name. The kit's axe test covers this (`detail-page.test.tsx:147`).

6. **Verified: layout in every state, light and dark, at 1280 and 375px. There is no horizontal scroll in any of the 36 captures.**
   - **1280:** the ID sits on the title line, after the h1 and before the status badges (lot, ID top 76 vs h1 72–100).
     - With a long sale title (two lines at 1280), the ID wraps to its own line under the title, followed by the badges. The edit pencil stays with the title.
   - **375:** the ID wraps under the title (lot: ID top 106 under h1 bottom 100; a three-line long title: 162 under 156). The UUID is 259px wide and fits without middle truncation at 375. `TruncatedText mode="middle"` would keep the last 10 characters if a narrower container ever clipped it.
   - **Copied:** the tick replaces the copy icon. **Failed:** a red alert icon. The value stays visible and selectable in both.
   - **Read-only:** a `read_only` staff viewer sees the ID and the "View only" badge, as the kit intends. The new lot test asserts this.

7. **Screenshots: what I did.** Running the real app needs the API, auth and a seeded DB, so I built a harness instead:
   - **Render:** a temporary vitest file (deleted afterwards, never committed) rendered the real `LotDetailShell` and `SaleDetailShell`, with the existing test mocks, real UUIDs, a short and a long lot title, and a long sale title.
   - **States:** for each of idle, copied (clipboard resolves) and failed (clipboard rejects), it clicked the real copy button, waited for `data-copy-status` and the live-region text, then saved the DOM.
   - **Styling:** a small Node server wrapped that DOM in the staff shell root (`data-staff-ui`, `data-staff-product="bid"`, `data-lax-density="staff"`). It served it with the CSS that `next build` compiled from `apps/web` (`globals.css` chunk plus the next/font Montserrat and Outfit faces), with `.dark` on `<html>` for dark.
   - **Capture:** Playwright Chromium took the shots, Tab-walked to the button for the focus ring, and measured the values above.
   - **Output:** 36 PNGs in `(scratch, not committed)`, with measurements in `pr1618/report.json`.
   - **Harness caveats:**
     - The "short lot" case ran with a role that came out view-only, so the 1280 lot shots show "View only" and no Edit or Publish. The sale shots show the full-access header with actions. The reference markup is identical either way.
     - Tooltips do not run in static DOM. That only affects the kit's truncation tooltip, which never triggers for a 36-character UUID at these widths.

8. **Verified: tests.**
   - `lot-detail-shell.test.tsx:137-147` checks that `lot_1` and the "Copy lot ID" button render for `read_only` staff.
   - `sale-detail-shell.test.tsx:86-92` checks `sale_1` and "Copy sale ID".
   - Neither test would pass without its one-line change, because `lot_1` and `sale_1` appear nowhere else as text.
   - This is the right layer: copy, announcement and failure behaviour are the kit's to test, and `detail-page.test.tsx:51-160` already covers them. Nothing else imports the two shells besides their route layouts.

9. **Gates I ran on `2841fea9`.** Only `pnpm turbo run build --filter=@auction/web^...` was done as setup; every other gate below was run as a check.
   - `pnpm install --frozen-lockfile`: clean.
   - `pnpm turbo run build --filter=@auction/web^...` (workspace packages, `--concurrency=2`): 33/33.
   - `vitest run --maxWorkers=2 src/components/admin/lot-detail src/components/admin/sale-detail`: 9 files, 97 tests pass.
   - `tsc -p apps/web/tsconfig.json --noEmit`: clean (2m08s).
   - Lints: `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime` and `lint:brand-name` all pass.
   - `biome check` on the 4 changed files: clean.
   - `next build` (apps/web):
     - What happened: compilation succeeded twice ("Compiled with warnings", the usual Prisma/OTel critical-dependency warnings). Both runs were then killed by the kernel (exit 137, out of memory) during "Linting and checking validity of types", because the 4-CPU, 15GB machine is shared with other reviewers.
     - Why I am not blocking on it: the type stage is covered by my clean `tsc --noEmit`, and the compiled CSS came from this build. CI's `build` job passed on this head.
     - Still, I did not see a complete local `next build`.

10. **Verified: CI on `2841fea9` is green.**
    - Passed: `ci-result`, `build`, `static-checks`, `build-packages`, web vitest 1–8/8, api and shop-api vitest, role and identity contracts, docker images and `browser-gates`.
    - Skipped by path filter: `shop-v1-phase-smoke`, `account-browser-gates` and `art-browser-gates`.
    - `mergeable_state` is `blocked` only for the required review.
