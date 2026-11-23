Verdict: SHIP

# Review: PR #1648, 16px field text on phones and touch screens (CSW-1, CSW-2 kit part)

Reviewed head `e776169f` (base: `main` at `8b8c310a`, PR is up to date with main). Independent review; the PR branch was not changed.

## Scope against the plan

Plan `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, section 6.1 "Field size and zoom on iPhone", PR 1: "`@auction/ui/lax`: the 16px step on phones for `fieldBox`, and `Textarea` set to `text-base md:text-sm` (CSW-1, CSW-2 kit part). Client density only."

| Row | Audit says | Found |
| --- | --- | --- |
| CSW-1 | `fieldSize.md`/`lg` and `NativeSelect` are `text-lax-14`, with no step on phones | `TextInput` md and lg, `TextArea`, `NativeSelect` and `TokenInput` now use `text-lax-field`. That's 14px/20px on a computer and 16px/24px below `md` (47.99rem) or on `pointer: coarse`. Staff density stays at 14px everywhere. |
| CSW-2 (kit part) | Shared `Textarea` is `text-sm` at every width | Now `text-base md:text-sm`, exactly as the PR row says. The local `text-sm` overrides are plan PR 2, correctly left out of this PR. |
| CSW-3 | Client control height 44px at every width | Plan PR 3. Not in this PR, correctly. |

The diff stays in scope: one token block in `lax-system.css` with a matching data mirror in `lax-system.ts` (`LAX_FIELD_TEXT`), an inline `@theme` mapping, five class swaps, the Textarea class, and `lax-field` registered as a font size in `tailwind-merge`, so it never cancels `text-lax-fg`. That last change is important, it's caught, and it's tested.

## Desktop unchanged (owner rule: no unintended visible change)

I rendered the real kit components (`TextInput` md/lg, `TextArea`, `NativeSelect`, `TokenInput`, the shared `Textarea`) with no density, client density and staff density against **lax.art's real production stylesheet**, built from `main` and from this PR. I measured computed size, line height and box size, and took captures:

- **1280px, fine pointer, light and dark:** every field reports the same font size, line height and element and box size before and after. With the focus caret out of the frame and dark transitions settled, the captures are **pixel-identical (0 px differ)** in light and in dark, on two separate runs each.
- The built CSS emits `.text-lax-field{font-size:var(--lax-field-text,var(--lax-text-14));line-height:var(--tw-leading,var(--lax-field-text-line,…))}`. That resolves to the same 14px/20px as the old `text-lax-14`, so `leading-*` overrides keep working through `--tw-leading`.

## Phones and touch screens (iOS zoom)

| Viewport | Kit fields (none / client) | Kit fields (staff) | Shared `Textarea` |
| --- | --- | --- | --- |
| 375px, mobile, touch (iPhone size), light and dark | **16px/24px** (was 14/20) | 14px/20px | **16px/24px** (was 14/20) |
| 375px window, fine pointer | 16px/24px | 14px/20px | 16px/24px |
| 1024px, touch (iPad size) | 16px/24px | 14px/20px | **14px/20px** (see note 1) |
| 1280px, fine pointer | 14px/20px | 14px/20px | 14px/20px |

- I tapped the first client field in the iPhone-size touch context. It takes focus with the 2px focus ring, `visualViewport.scale` stays 1, and there's no horizontal scroll. Chromium doesn't emulate iOS Safari's zoom on focus, so the real guarantee is the computed size of 16px or more, which holds for every public and client kit field.
- Single-line fields keep their heights (44px on touch, 36px at a narrow fine-pointer width). Only the multi-line `TextArea` grows, from 78px to 90px, because its line height goes from 20px to 24px. That's the "phone field text grows by 2px" the plan expects.
- Layout and colours are unchanged in light and dark. Only the text size steps.

## Accessibility

- A larger input text size on phones helps readability, and the zoom-on-focus loss of context goes away.
- The new jsdom test runs axe (wcag2a/aa, 21, 22aa) over a labelled form of `TextInput`, `NativeSelect` and `TextArea`: 0 violations. Colours and contrast don't change, since the PR only touches size tokens.
- Focus ring: unchanged (2px outline) on desktop and touch.

## Code quality

- The token lives once in `lax-system.css`, mirrored as data in `LAX_FIELD_TEXT`. The kit reads it through one utility, and the components swap one class each.
- `@theme inline` is the right call. It resolves `var(--lax-field-text)` on the field itself, so the step follows the density region the field sits in (including a client region nested in a staff shell, and portalled layers, which carry `data-lax-density` through `useLayerAttributes`), not the value resolved on `:root`.
- The cascade is ordered deliberately: the staff rule comes after the touch media rule, so staff wins on a staff `<html>` on a tablet. The comments explain the why and are concise.

## Tests

- `field-text-resolved.test.ts` (8 tests, real Chromium, not skipped here): computed sizes for no density, client, staff and client-in-staff on a computer, a 375px phone, a 375px window and a 1024px touch screen, asserted against `LAX_FIELD_TEXT`, plus a guard that touch text is never under 16px.
- `field-text.test.tsx` (6 tests): class wiring for every control, the `tailwind-merge` behaviour, `sm` staying on `text-lax-ui`, the Textarea classes, and axe.
- `@auction/ui` **97 files, 873 tests** passed. `@auction/branding` **17 files, 393 tests** passed.
- Downstream: staff-ui 829, marketing-ui 771, account 1082, art 869, shop 803, shop-admin 2078 tests, all passed. Bid web (`apps/web`) **1581 files, 10580 tests passed** (10 skipped, as on main).
- `tsc --noEmit`: clean for `packages/ui`, `packages/branding` and `apps/web`.
- `next build` (lax.art, on this PR): success. The built CSS contains the token and utility above.

## Guardrails run

All exited 0: `biome check .` (3 pre-existing, unrelated warnings in staff-ui), `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:compositor`, `lint:test-mocks`, `lint:datetime`, `lint:staff-legacy-shell`, `ci:shop-architecture`.

## Non-blocking notes (follow-ups)

1. **Shared `Textarea` on touch screens at or above `md`:** `text-base md:text-sm` matches the PR row word for word. The plan's Fix line, though, says the shared `Textarea` steps to 16px "below `md` and on coarse pointers", and the kit fields do follow pointer. On a 1024px touch screen, the kit `TextArea` is 16px but the shared `Textarea` is 14px. Consider `pointer-coarse:text-base` (Tailwind v4 has the `pointer-coarse` variant) or reading `text-lax-field` there too, so the two text areas never differ on an iPad. This doesn't block CSW-2: the iPhone zoom case is fixed.
2. **Compact `TextInput size="sm"` stays on `text-lax-ui`** (14px in client density). It's out of the audit row (CSW-1 names md/lg), and the PR tests it deliberately. But Bid's account switcher uses it in a client context: the "Find an account" filter in `apps/web/src/components/layout/account-switcher/account-switcher-list.tsx:293`, which also renders in the phone sheet when the account list is long enough to filter. That one field will still zoom on iPhone. Worth an audit row, or using `text-lax-field` for `sm` outside staff density.
3. The shared shadcn `Textarea` isn't density-aware, so it shows 16px inside a staff region on a phone. That's harmless and noted only for completeness.
