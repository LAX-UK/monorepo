Verdict: SHIP

# Review of #1587: lax.art long emails wrap in the account header

Plan: phase-4 fix plan, group 8 PR 1 (CSW-87 †). Reviewed head `40fcc793` against `origin/main` `aece38ae`.

## Plan conformance

- CSW-87 recommends `min-w-0 break-all`. `apps/art/src/components/account/art-account-shell.tsx:39` adds
  `max-w-full min-w-0` to the column and `:44` adds `break-all` to the email. The second site the row names,
  `apps/art/src/components/exhibition/art-exhibition-contact-links.tsx:19-23`, adds `break-all` to the email link only;
  the shared `CONTACT_LINK` constant (also used by `art-exhibition-facts.tsx`) is unchanged, so the venue and map links
  are untouched. Exactly the recommended fix, nothing more.
- The lax.art logo is untouched (checked in the screenshots). No accent, face or motion change.
- The row is marked † ("verify on test"): the reviewer's run below reproduces the overflow on main and its fix, which is
  the evidence the verify list asks for.

## Findings (none block)

1. **Test brittleness (nit).** `art-account-shell.test.tsx:31-35` matches rendered markup with a regex that depends on
   the class order inside `className` and on there being no nested `</div>`. A class reorder by Biome or a wrapper div
   would fail it without a behaviour change. Acceptable at this layer (the commit notes lax.art tests render without `@testing-library/react`); consider a
   DOM query if that library is added.

## Verification (run by the reviewer)

- `@auction/art` vitest (`--maxWorkers=2`): 113 files, 856 tests pass. `tsc --noEmit`: pass. `biome check`: pass.
- `next build` (art): pass.
- Playwright on the real lax.art dev server, temporary uncommitted route rendering `ArtAccountShell` and
  `contactLinkLines` with an 80-character unbroken email, light and dark, 375px and 1280px:
  - **main:** `scrollWidth` 611px at 375px in both themes (the page scrolls sideways).
  - **this PR:** `scrollWidth` 375px in both themes; the email wraps inside the band and inside the contact link;
    1280px unchanged.
- Conflicts with the other six PRs in this batch: none.
