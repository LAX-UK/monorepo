Verdict: SHIP

# Review of PR #1613 (fix/staff-ui-read-only-actions @ cbfe2fa3)

"feat(staff-ui): StaffButton edits in read-only views, FormPage access and NeedsWiderScreen (1.7 kit)"

## Summary

The PR does what plan group 1.7 PR 1 asks: "staff-ui: `StaffButton` read-only, `FormPage access`, and
`NeedsWiderScreen`. No visible change until used." It adds nothing beyond that. The Bid sale cover (STF-69),
the LAX editors (STF-70) and the `NeedsWiderScreen` adoption (STF-75) are left to PRs 2, 3 and 6, which is
correct. It reuses kit parts only (`ReadOnlyView`/`StaffReadOnly`, `ViewOnlyBadge`, `AccessDeniedState`,
`Notice`, staff tokens). It adds no colours and no hardcoded values apart from the 1024px constant (see 5).

Default behaviour is unchanged. `edits` defaults to false and nobody passes it yet. A `FormPage` without
`access` or `editRequires` resolves to `full` and renders the same tree as before, apart from the client
boundary. Every existing `FormPage` consumer at the PR head (18 files in Bid admin, 16 of them server components, and 2 in LAX Admin) passes only nodes and
strings, so the new `"use client"` breaks no server-component consumer. tsc and the app tests confirm this.
All checks pass. A real browser render of every state, at 375px and 1280px in light and dark, shows no
horizontal scroll. Each half of `NeedsWiderScreen` is unreachable by keyboard when it is hidden.

Nothing blocks the merge. Finding 1 needs fixing before PR 3 ("artwork and merchandise editors use
`FormPage access`") can claim STF-70, because the standard now marks PRM-3 `MET` for `FormPage`. That claim
holds only for the fields that read the read-only context.

## Findings

1. **should-fix** `packages/staff-ui/src/templates/form-page.tsx:30` (JSDoc), `packages/staff-ui/README.md:147-150`,
   `docs/design/staff-design-standard.md:1403-1405`: these say a read-only `FormPage` shows "values as
   read-only text … not greyed controls". `ReadOnlyView` only reaches the controls that read
   `useReadOnlyView`/`field.readOnly`: `TextInput`, `TextArea`, `EnumSelect`, `EntityPicker`, `DateInput`,
   `RichTextField` and `StaffCheckbox`. `NativeSelect` (`packages/ui/src/lax/native-select.tsx:26`),
   `StaffSwitch` (`packages/staff-ui/src/primitives/choice.tsx:115`), `ToggleRow`, `SelectMenu`,
   `FilePickerButton`, `FileDropzone`, `MediaGrid` and `ListEditor` (its own `readOnly = false` prop,
   `forms/list-editor.tsx:24`) all stay live. The browser render confirms it. In the read-only and
   `editRequires`-derived states, the NativeSelect is enabled and drawn as an editable box, and the switch is
   in the tab order, drawn as an active control. The kit gap existed before this PR, but this PR documents
   PRM-3 as met for `FormPage`. The LAX artwork editor that PR 3 targets uses switches and selects, so STF-70
   would stay open. Fix: either make `StaffSwitch`/`NativeSelect` (and `ListEditor`'s default, the kit's
   upload parts) read `useReadOnlyView()`, or narrow the docs to the fields that honour it and list the
   others as a known gap for PR 3. Add a `FormPage` read-only test with a switch and a select.
2. **should-fix** `packages/staff-ui/src/templates/form-page.tsx:84`: `primaryAction` is dropped whenever
   `access !== "full"`, including access derived from `editRequires`. `DetailPage`
   (`detail-page.tsx`, the `actionable` comment) and `ListPage` (`list-page.tsx:263`) deliberately keep the
   primary action when access is derived and let its own `requires` decide. The README says `FormPage` takes
   "the same `access` … as `DetailPage`", but it behaves differently, and it also hides look-only actions
   (the test drops "Preview"). Fix, in line with the new `edits` model: render the header's
   `primaryAction` (and `notice`, see 6) inside `<ReadOnlyView readOnly={readOnly}>`. A Save marked `edits`
   then disappears and a Preview stays. Otherwise, document the divergence in the prop JSDoc and README.
3. **should-fix** `packages/staff-ui/src/display/states.tsx:140` (reused by this PR): `ViewOnlyBadge` gives
   the role reason only as a `title` on a non-focusable `span`. That is hover-only: keyboard users cannot
   reach it and screen readers do not reliably announce it. The badge existed before (DetailPage/ListPage), so
   this does not block this PR, but the read-only reason for `FormPage` now depends on it. Fix: render the
   role as visible text ("View only · Finance") or as an `sr-only` suffix, as the `DetailPage` prop comment
   already describes.
4. **should-fix** `packages/staff-ui/src/templates/form-page.test.tsx:55-134`: no test covers how explicit
   `access` and `editRequires` combine: `access="full"` with `editRequires` the person lacks must stay full,
   and `access="read-only"` when `can()` is true must stay read-only. No test checks that `notice`,
   `description` and `tabs` are hidden when denied, or that `roleLabel` overrides the provider's role. The
   button test "nested part of a read-only view" covers inner `readOnly={false}` not re-enabling, which is
   good. Add the two precedence cases and one denied case that passes a `notice`.
5. **nit** `packages/staff-ui/src/display/needs-wider-screen.tsx:5,30,39`: `NEEDS_WIDER_SCREEN_MIN_PX = 1024`
   repeats Tailwind's `lg` breakpoint, and the notice's sentence uses the constant while the switch uses
   `lg:`. If `--breakpoint-lg` ever changes, the sentence becomes untrue. Add a comment that ties the two, or
   a test that reads the breakpoint. `data-staff-narrow-screen` is not used anywhere: remove it, or say what
   it is for (an e2e hook?).
6. **nit** `packages/staff-ui/src/templates/form-page.tsx:95`: in read-only, `notice` (and `tabs`) render
   outside the `ReadOnlyView`. A kit button marked `edits` in a notice stays visible, for example "Keep
   mine" or "Reload" in the merchandise conflict banner that PR 3 will touch. Wrap `notice` too (see 2).
7. **nit** `packages/staff-ui/src/display/needs-wider-screen.tsx:13-41`: the switch is CSS only, so on a
   phone `children` still mount, with their effects, sockets, polling and ids, and the `narrow` view mounts
   on desktop. This matches today's clerk console and is the right trade-off for SSR. Say it in the JSDoc so
   adopters in PR 6 lazy-mount heavy tools and avoid duplicate ids between `narrow` and `children`.
8. **nit** `packages/staff-ui/src/templates/form-page.tsx:1`: `"use client"` also turns `FormPageSkeleton`
   (used only by server `loading.tsx` files in Bid admin) into a client module. The JS cost is small and
   `DetailPage` is already client, but the skeleton could move to its own server-safe file.
9. **nit** behaviour to note, not a code defect: when the `edits` Save is left out, a read-only form with a
   single text field still submits implicitly on Enter (HTML implicit submission). Server checks (PRM-4)
   cover it. Removing an `edits` button while it has focus (access changing live) drops focus to `body`.
   Access is fixed per render today, so this is theoretical.

## Checks run

All at the PR head cbfe2fa3, after `pnpm install --frozen-lockfile` (OK) and
`turbo run build --filter=@auction/staff-ui... --concurrency=2` (4/4 tasks OK, staff-ui build OK).

| Command | Result |
| --- | --- |
| `packages/staff-ui: vitest run --maxWorkers=2` | 89 files, 748 tests passed |
| `packages/staff-ui: tsc -p tsconfig.json --noEmit` | pass |
| `packages/staff-ui: tsc -p tsconfig.json` (build) | pass, `"use client"` preserved in `dist/templates/form-page.js` |
| `turbo run typecheck --filter=@auction/web --filter=@auction/shop-admin --concurrency=2` | 37/37 tasks pass |
| `apps/shop-admin: vitest run --maxWorkers=2` | 182 files, 1985 tests passed |
| `apps/web: vitest run --maxWorkers=2 src/components/admin src/app/admin src/features/saleroom src/lib/admin` | 483 files, 3453 tests passed |
| `biome check .` (root) | pass, 17983 files, 3 warnings, all in the unchanged `changes-table.contrast.test.ts` |
| `biome check` on the 9 changed files | clean |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:client-boundary`, `lint:deps`, `lint:admin-capability-drift`, `lint:lib-admin-boundaries`, `lint:web-guardrails`, `lint:test-mocks`, `lint:brand-name`, `lint:datetime`, `lint:compositor` | all exit 0 |
| Consumer grep | `FormPage` has 18 consumer files in `apps/web` at the PR head (16 server components, all passing only nodes and strings) and 2 in `apps/shop-admin`; nobody passes `edits`, `access` or `editRequires` yet |

## Screenshots

There is no Storybook. I built a throwaway preview outside the repo (scratchpad: esbuild bundle of
`packages/staff-ui/src` plus Tailwind 4 with the real `brand-primitives`, `lax-system`, `lax-theme` and
staff `theme.css`, inside a `[data-staff-ui]` root, with the theme set the way `applyStaffTheme` sets it). It
used system fonts, not Montserrat/Outfit. I captured it with Playwright chromium, using a full-page
screenshot plus DOM probes and a 14-step Tab walk. That gave 20 captures: 5 states x light/dark x 375/1280,
with no console errors and `scrollWidth == clientWidth` in all 20 (no horizontal scroll at 375px).

- **full**: a normal form; Preview, Cancel and Save are present and the title is editable; no View only badge.
- **read-only** (`access="read-only" roleLabel="Finance"`): the "View only" badge sits beside the Live
  status; Preview and Save are gone and Cancel stays; Title and EnumSelect render as read-only boxes and
  the checkbox as a static mark. **The NativeSelect is enabled and the StaffSwitch is in the tab order as a
  live control** (finding 1). Readable in both themes.
- **derived** (`StaffAccessProvider can:()=>false` + `editRequires`): the same as read-only.
- **denied**: the breadcrumbs and h1 stay; description, status and form are gone; the `AccessDeniedState`
  card reads "You don't have access to Artworks … Catalogue editor role", with correct contrast in dark.
  Tab reaches only the breadcrumbs.
- **NeedsWiderScreen**: at 375px the info Notice reads "Live clerking needs a screen at least 1024px wide." with
  the narrow view under it; the desktop "Hammer" button is hidden and not focusable (the Tab walk reaches
  nothing). At 1280px the tool shows, the notice is hidden, and Tab reaches only the tool. It looks the same
  as the existing Bid clerk-console notice.

No screenshots are committed.
