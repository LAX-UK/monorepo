Verdict: FIX FIRST

# Review of PR #1679: one lax PasswordInput with a 44px reveal per field (CSW-21 kit)

Reviewed head: branch `feat/ui-lax-password-input` at `d282e4c9c`, against `origin/main` at `ae0a039d2`.

## Plan and audit match

- This is plan 6.4, PR 3, kit part only: "`@auction/ui/lax`: `PasswordInput`, adopted by Bid activation and Account. Hosted mirrors it (CSW-21)". Doing the kit first, then each adoption as its own PR, is the wave 5 order. The PR has no visible change on its own.
- It's built on `TextInput` and `Field` context, so the border, radius, focus, error, disabled and `aria-required` treatment come from the kit and aren't duplicated. That's good, SOLID reuse.
- `autoComplete` defaults to `current-password`. Spellcheck, autocapitalise and autocorrect are off, and there's one reveal per field. All of this matches CSW-21.
- The `docs/FORMS.md` rule is short and in the right section.

## Blocking

1. **The reveal changes its name *and* sets `aria-pressed`, and that conflicts with the hosted control this is meant to mirror.** The button's `aria-label` flips between "Show password" and "Hide password", and it also carries `aria-pressed`. A toggle button must keep one name and let `aria-pressed` carry the state (WAI-ARIA APG, button pattern). Doing both makes screen readers announce "Hide password, toggle button, pressed", which reads as "hiding is on".
   - Hosted sign-in already does this correctly, and documents it: `packages/auth/src/hosted-auth/html.ts:187`, "The toggle keeps one name ("Show password") and reports [its state with aria-pressed]", with `aria-label="Show password" aria-pressed="false"` at `:228`. The plan says hosted *mirrors* the kit. Shipping the opposite pattern in the kit means either the mirror PR regresses hosted, or the two products announce the control differently, which goes against the owner's consistency rule.
   - Fix: keep `aria-label="Show password"` fixed and keep `aria-pressed={visible}`. Only the icon swaps. Update the test that expects "Hide password", and assert that the name stays the same across clicks.

## Should fix (here or as a named follow-up)

2. **The 44px target only applies on touch.** On a computer, at `size="md"`, the reveal measures 44 × 34px (I measured it at 1280px). It's 44 × 44 at 375px. 34px is above WCAG 2.2's 24px minimum, but the plan's wording is "a 44px reveal per field", and the hosted mirror is described as going "36px → 44px". Either confirm with the owner that 44px wide is enough, and say so in the plan's 6.4 notes, or recommend `size="lg"` (44px at every pointer) for password fields in `FORMS.md`.
3. **A disabled field's eye doesn't dim.** On a disabled `Field`, the button is disabled, but the icon keeps `text-lax-muted` (rgb(102,105,105) in both states). Add `disabled:text-lax-disabled-fg` to the button so it matches the disabled field text.
4. **"Caps Lock is on" isn't announced when it appears.** It's added to `aria-describedby`, but most screen readers don't re-read a description while focus stays in the field. Give the line `role="status"` (or put it in a polite live region) so it's announced when Caps Lock turns on.
5. **`boxClassName` changes meaning.** On `TextInput`, `boxClassName` styles the field box. On `PasswordInput`, it styles the column wrapper, and the box gets a fixed `pr-0`. That's fine for width and margins, but a caller who passes box styling (for example Account's `h-11 bg-surface`) will be surprised. Document the difference in the prop's JSDoc, or rename it to `className` on the wrapper.

## Checks run (on the PR head)

- `packages/ui`: `vitest run --maxWorkers=2`: 101 files, 911 tests pass. `tsc --noEmit`: pass. `build`: pass, `dist/lax/password-input.js` emitted.
- `biome check` on the 4 changed source and doc files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Screenshots (independent)

I rendered three `Field` + `PasswordInput`s (revealed with a hint, invalid, and disabled) under client density, with Bid web's `globals.css` (compiled with Tailwind 4) and the self-hosted fonts. I shot them in Chromium at 375px and 1280px, light and dark. The screenshots aren't committed.

- The box, edge, error edge and inline error match the other lax fields in both themes. The eye and eye-off icons are muted and centred, and the revealed state shows the eye-off icon.
- Reveal size: 44 × 44px at 375px and 44 × 34px at 1280px (see point 2).
- Disabled: the box is sunken, but the eye isn't dimmed (see point 3).
- Outfit only. No accent colour. No horizontal overflow at 375px (0px).

## Overlap with open PRs (#1657 to #1682)

- `packages/ui/package.json` is shared with #1666 and #1677, and `packages/ui/src/lax/index.ts` with #1666. I test-merged #1679 with each on top of `origin/main`, and both merge cleanly (separate hunks).

## Fixes after review

Fixed on `feat/ui-lax-password-input` at `ba7593c1` (after merging `origin/main` in, no rebase).

1. **The reveal changes its name and sets `aria-pressed`** (blocking): the button keeps `aria-label="Show password"` in both states, and `aria-pressed={visible}` alone carries the state, as the hosted toggle does. Only the icon swaps. The JSDoc says so. The reveal test now checks `aria-pressed` on each button, and a new test clicks three times and asserts the name stays "Show password" and no "Hide password" button exists.
2. **44px only on touch**: kept `md` by default, so password fields line up with the rest of the form, and recorded the decision in plan 6.4 PR 3 and `docs/FORMS.md`. The reveal is 44px square on touch and phones (`lax-target`, like every lax control) and 44px × field height (34–36px) with a mouse, above the WCAG 2.2 24px minimum. A form that wants 44px at every pointer passes `size="lg"` to all its fields. The plan marks "Owner to confirm that 44px wide is enough with a mouse".
3. **A disabled field's eye doesn't dim**: added `disabled:text-lax-disabled-fg` to the button. Measured in Chromium: disabled rgb(127,130,130) against enabled rgb(91,94,94) in light, and rgb(122,125,125) against rgb(164,167,167) in dark. Test added.
4. **"Caps Lock is on" isn't announced**: the line now sits in an always-mounted `<output>` (implicit `role="status"`, polite). Biome's `useSemanticElements` asks for `<output>` over `role="status"`. When it's empty it takes no space. The line keeps its 4px gap (`mt-1` in place of the wrapper's `gap-1`), so nothing moves. Tests: the live region is on the page and empty before Caps Lock, and it holds the line after.
5. **`boxClassName` changes meaning**: `PasswordInputProps` redeclares `boxClassName` with JSDoc. It holds the classes for the wrapper around the field box and the Caps Lock line (width, margins), it doesn't reach the box, and `className` still styles the input. Test added: the class lands on the wrapper, not on the box.

Checks after the fixes: `packages/ui` `vitest run --maxWorkers=2` (105 files, 955 tests pass), `tsc --noEmit` pass, `build` pass. `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor` and `lint:test-mocks` all pass. `biome check` is clean.

Screenshots (not committed): a temporary Bid dev page showed revealed, error with Caps Lock, and disabled, at 375px (touch) and 1280px, light and dark. Each reveal says "Show password", with pressed true or false. Reveals measure 44 × 44 at 375px and 44 × 34 at 1280px. No horizontal overflow.

## Final recheck (head ba7593c1)

Verdict: SHIP

Rechecked on `feat/ui-lax-password-input` at `ba7593c19af81dfb70ef855ead7fc4c595d7a155`. The PR branch was not changed. It merges cleanly into the current `origin/main` (`5eda92d1`). No commit since its base touches `packages/ui/package.json`, `packages/ui/src/lax/index.ts` or `docs/FORMS.md`. It also merges cleanly with #1677 and #1685.

Blocking and should-fix items:

1. **One name, state in `aria-pressed`** (blocking): fixed. Every reveal has `aria-label="Show password"`, revealed or not, and `aria-pressed` reads `true` or `false`. No "Hide password" name is left in the code. Only the icon changes (eye, then eye-off). This matches hosted sign-in (`packages/auth/src/hosted-auth/html.ts`).
2. **44px with a mouse**: recorded as a decision in plan 6.4 PR 3 and `docs/FORMS.md`, with "Owner to confirm" open. Measured at 44 × 44 at 375px (touch) and 44 × 34 at 1280px, above the WCAG 2.2 24px minimum.
3. **Disabled eye dims**: fixed.
   - Light: rgb(127,130,130) disabled, against rgb(91,94,94) enabled.
   - Dark: rgb(122,125,125) disabled, against rgb(164,167,167) enabled.
4. **Caps Lock is announced**: fixed. Each field has an always-mounted, empty `<output>` (implicit `role="status"`). A keydown with Caps Lock on puts "Caps Lock is on" in it and adds its id to the field's `aria-describedby`, after the error id. Blur empties it and removes the id.
5. **`boxClassName`**: documented on `PasswordInputProps`. It styles the wrapper, not the box. Tested.

Checks on the head:

- CI: every check run is green, including `browser-gates`, `ui-chromium`, `build`, `test`, `static-checks` and web vitest 1–8. `shop-v1-phase-smoke` was skipped, which is expected.
- `packages/ui`:
  - `vitest run --maxWorkers=2`: 105 files, 955 tests pass, 10 of them in `password-input.test.tsx`.
  - `tsc --noEmit`: pass.
  - `build`: pass, `dist/lax/password-input.js` emitted.
- `biome check` on the changed files: clean.
- Lints: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:test-mocks`, `lint:staff-legacy-shell`: all pass.

Screenshots (independent, not committed):

- Setup: a temporary page under Bid's `next dev` (removed afterwards) at client density. It had three `Field` + `PasswordInput`s: revealed with a hint, invalid with Caps Lock, and disabled.
- I shot it at 375px (touch) and 1280px, light and dark.
- Results:
  - The box, error edge, inline error and disabled box match the other lax fields in both themes.
  - The text is Outfit.
  - The revealed field shows its text and the eye-off icon.
  - "Caps Lock is on" sits 4px under the box, above the error.
  - No horizontal overflow (0px).

Nothing new broke. No product imports `PasswordInput` yet, so there's no visible change until the adoption PRs land.

Main moved on during the recheck (to `78286c25`, with #1660, #1665, #1666, #1667, #1681 and #1686 merged). The PR still merges cleanly. On `main` with #1677, #1679 and #1685 merged in (a local check only, nothing pushed):

- `packages/ui` vitest: 107 files, 991 tests pass.
- `apps/web` `src/lib/pwa`, `src/lib/push` and `src/components/pwa`: 27 tests pass.
- `tsc` passes in `packages/ui`, `apps/web` and `apps/shop`.
- `biome check` and all the lints above pass, including #1667's field text-size guardrail.

The verdict stands.
