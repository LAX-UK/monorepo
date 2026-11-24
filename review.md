Verdict: SHIP

# Review of PR #1678: Bid's workspace and catalogue media labels are sentence case, with no wide tracking (TCM-14)

Reviewed head: branch `fix/web-sentence-case-workspace-media` at `6a243fe40`, against `origin/main` at `ae0a039d2`.

## Plan and audit match

- This is plan 3.3, PR 1: "remove `uppercase` and wide tracking, one component family per PR". This is the Bid workspace and catalogue media slice of TCM-14.
- Only `uppercase` and the caps tracking (`tracking-wide*`, `--text-label-caps-tracking`, `0.12em`) are removed. The 10px sizes and `font-bold` are left for 3.3 PRs 3 and 4, as the plan orders.
- I checked the label values that are no longer forced into capitals:
  - Press placeholder: the label is the outlet name (`press-coverage-card-media.tsx:39`), so it now shows as the outlet writes it ("The Art Newspaper"), which is better.
  - Media card: "Image N", "Primary" and the admin "Main" are already sentence case. No lowercase source string becomes visible.

## Blocking

None.

## Should fix (here or as a named follow-up)

1. **Bid admin changes too, and the PR body doesn't list it.** `CatalogMediaCard` is also rendered through `catalog-ordered-image-collection` and `image-gallery-manager` on Bid admin's image fields (`admin/lot-catalogue-images-field.tsx:26`, `admin/sale-form/steps/identity-step.tsx:54`, `admin/sale-lots-tab/emergency-add-lot-dialog.tsx:329`, with the "Main" badge). That's within plan 3.3's apps (Bid admin is listed), so the change is fine. But design rule 1 asks that every product rendering a changed shared element be listed. Add Bid admin's lot, sale and emergency-add image fields to "Pages whose look changes".
2. **Two of the six edited components are dead code.** `SortableImageCard` has no importers. `CatalogListMobileSummary` is only re-exported from `admin/catalog/index.ts` and never used (it's also named in `CATALOG-UI-STANDARD.md`). The PR body says so. Restyling unused components adds review surface for nothing. Prefer deleting both, with the barrel export and the doc mention, in a small cleanup PR, and dropping them from `WORKSPACE_MEDIA_SOURCES`.
3. `label-case.ts` repeats `@auction/ui`'s rule. See the note on #1675: fold the rule into one lint at the end of 3.3 PR 1.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2` over `components/forms`, `components/dashboard`, `components/illustrations`, `components/sections/press` and `components/admin/catalog`: 65 files, 299 tests pass. `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 8 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.
- A grep of `forms/catalog-media` and the readiness checklist finds no `uppercase` or `tracking-wide*` left.

## Screenshots (independent)

I rendered the real `CatalogMediaDropzone`, two `CatalogMediaCard`s (one primary) and `PressMentionTypePlaceholder` with an outlet name, with Bid's `globals.css` (compiled with Tailwind 4) and the self-hosted fonts. I shot them in Chromium at 375px and 1280px, light and dark. The screenshots aren't committed.

- The badges "Image 1", "Primary" and "Image 2" read as written and still fit on one line on a 2-up grid at 375px. The dropzone title and the press outlet label read naturally.
- Colours are unchanged in both themes. Outfit only. No horizontal overflow at 375px (0px).

## Overlap with open PRs (#1657 to #1682)

- `apps/web/src/test/label-case.ts` is shared with #1673, #1675 and #1681, and is byte-identical in all four. There's no other shared file.
