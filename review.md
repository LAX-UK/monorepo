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
