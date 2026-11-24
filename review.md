Verdict: SHIP

# Review of PR #1682: Bid's sign-up terms box is the lax Checkbox (CSW-18)

Reviewed head: branch `fix/web-onboarding-terms-checkbox` at `4e406f333`, against `origin/main` at `1df7caeb0`.

## Plan and audit match

- This is plan 6.4, PR 4: "Checkbox adoption, one surface per PR (CSW-18)". It covers exactly one surface, the Bid sign-up terms box in `RHFCheckboxField`, which has one caller (`AccountOnboardingForm`). The scope matches.
- CSW-18's "24px with a CTA border (Bid terms)" is gone. The box is now the kit's lax `Checkbox`: 20px under the form's client density (the form already sets `laxDensityAttributes("client")`), 4px radius, the 3:1 control edge, and an ink fill when ticked.
- The local skin is removed in full, with only `cursor-pointer` left. No navy, no teal, no CTA tone. Fonts are untouched.
- CSW-19's invalid wiring (`aria-invalid`, `aria-describedby`, `FieldError`) is unchanged, and its test still passes.
- CSW-22 (terms once) is owner-gated and correctly left alone.

## Blocking

None.

## Should fix (here or as a named follow-up)

1. **An invalid checkbox has no danger edge, but the other invalid fields on the same form do.** After a failed submit, First name and Last name get the red lax edge, while the terms box keeps the grey control edge. Only the inline error below it shows the problem. This isn't a regression, since the old shadcn box had no invalid style either (it had the CTA border). But the kit `Checkbox` has no `aria-invalid:border-lax-danger` rule, and `lax/input`, `lax/native-select` and `lax/token-input` all have one. Every remaining CSW-18 adoption PR will inherit the gap. Suggested follow-up: a kit PR that adds `aria-[invalid=true]:border-lax-danger` to `lax/checkbox.tsx`, with a test, before the next surfaces move over.
2. The PR body should name that follow-up, or say that the form-error rule is met by the inline error and summary alone for checkboxes.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2 src/components/auth`: 8 files, 32 tests pass, including the new density and axe tests. `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 2 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Screenshots (independent)

I rendered the real `AccountOnboardingForm` in its failed-submit state with Bid's `globals.css` (compiled with Tailwind 4) and the self-hosted Montserrat and Outfit. I shot it in Chromium at 375px and 1280px, light and dark. The screenshots aren't committed.

- The box measures 20 × 20px with a 4px radius. Its top lines up with the first line of the label, and the label still wraps cleanly at 375px.
- Light: grey control edge on white. Dark: grey edge on the dark surface, the same as every lax checkbox. The inline error sits under it and matches the summary link.
- No horizontal overflow at 375px (0px). Outfit only. No accent colour on the box.

## Other notes

- The tap area is the 44px-ish label row, as before. The 20px box alone is above the WCAG 2.2 target minimum. This is fine.
- Removing `mt-0.5` is right: the 20px box and the 18px label line now top-align, within 1px of optical centre.
- Clean, single-purpose change. There's no new abstraction and no duplicate of a kit piece.

## Overlap with open PRs (#1657 to #1681)

- No shared files with any open PR in #1657 to #1681.
