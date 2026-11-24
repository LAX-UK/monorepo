Verdict: SHIP

# Review of PR #1676: the address country is a native select that autofill can fill (CSW-20)

Reviewed head: branch `fix/account-country-native-select` at `7f94ecb92`, against `origin/main` at `1df7caeb0`.

## Plan and audit match

- This is plan 6.4, PR 2: "Account and Bid web: the country picker as `NativeSelect` (CSW-20)". This PR does the Account half and names Bid's organisation details as a follow-up PR. That fits the "one app at a time" rule.
- CSW-20: Account's address country was a Radix `Select`, which autofill can't set. It's now the kit's lax `NativeSelect`, with `name="country"`, `autocomplete="country"` and ISO code values. That's the same contract Shop checkout uses.
- No other Account form uses a Radix country select, so this closes CSW-20 for Account.
- The value, validation, `aria-invalid` and `aria-describedby` wiring are unchanged. The kit spreads caller props after its own, so the explicit `aria-invalid` and `aria-describedby` win, as intended.
- Teal stays on Account's button only. No navy. Fonts are Outfit and Montserrat only.

## Blocking

None.

## Should fix (here or as a named follow-up)

1. **Two field skins on one form.** The country box uses the lax `fieldBox` (`border-lax-control-edge` and the lax focus outline). Every other field on the form uses Account's `FIELD` on the base `Input` (`border-control-border` and a 2px `ring-primary`). I measured the edges at 1280px:
   - Light: country rgb(138,141,141), inputs rgb(128,128,128).
   - Dark: country rgb(110,114,114), inputs rgb(133,133,133).
   - The focus treatment also differs (an outline versus a ring), though both are ink in Account.

   This is small and expected while Account is part-way onto the kit, and the PR body states it. The follow-up that moves Account's `FIELD` inputs onto lax `Input` and `Field` should be named, so the form ends with one skin.
2. `COUNTRY_FIELD = "h-11 bg-surface"` duplicates two of `FIELD`'s tokens. The kit already sets the edge and the invalid edge, so a local constant is reasonable. Consider a one-line comment saying why `FIELD` isn't reused (its `aria-[invalid=true]` and border classes target the control, not the kit's wrapper), or inline the two classes.
3. Nit: in `address-form.test.tsx`, the `// @vitest-environment jsdom` pragma sits after the first import, probably because of import sorting. Vitest still finds it, but every other Account test has it on line 1. Move it to the top for consistency.

## Checks run (on the PR head)

- `apps/account`: `vitest run --maxWorkers=2 src/components`: 39 files, 267 tests pass. `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 2 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Screenshots (independent)

I rendered the real `AddressForm` after a failed save, with Account's `globals.css` (compiled with Tailwind 4) and the self-hosted Montserrat and Outfit. I shot it in Chromium at 375px and 1280px, light and dark. The screenshots aren't committed.

- The country box is 44px, 6px radius, the same surface as the other fields, with the chevron 12px from the right. It lines up with the text fields in both columns.
- Field text is 16px at 375px (so iOS won't zoom) and 14px at 1280px, matching the inputs.
- The invalid fields keep their red edge and inline error. Country is valid by default, and the kit would give it the danger edge if it were invalid.
- No horizontal overflow at 375px (0px).

## Other notes

- Using `NativeSelect` here is the plan's intended kit piece, so there's no duplication.
- Dropping the Radix `Select` removes a popover from this form, which is lighter on phones.

## Overlap with open PRs (#1657 to #1682)

- No shared files with any open PR.
