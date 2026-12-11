# Accessibility

Every LAX product targets WCAG 2.2 AA. The kit is built so that the accessible choice is the default one: components carry their own focus ring, target size, labels and announcements.

## Contrast

| What | Minimum | Tokens |
| --- | --- | --- |
| Body and label text | 4.5:1 | `lax-fg`, `lax-muted`, `lax-subtle`, `lax-danger` on every surface (`lax-canvas`, `lax-page`, `lax-side`, `lax-surface`, `lax-sunken`, `lax-raised`) |
| Status text on its tint | 4.5:1 | `lax-<tone>-fg` on `lax-<tone>-bg` |
| Button labels | 4.5:1 | `lax-on-ink` on `lax-ink` and its hover and pressed fills; `lax-on-danger` on `lax-danger-solid` and its hover and pressed fills |
| Control edges | 3:1 | `lax-control-edge` around fields, checkboxes, switches and the like |
| Focus ring | 3:1 | `lax-focus` |
| Icons and status dots | 3:1 | `lax-<tone>-dot`, and icons in `lax-muted` or stronger |
| Disabled text | 3:1, by design | `lax-disabled-fg` reads as unavailable but stays legible; WCAG does not require more for disabled controls |

Hairlines (`lax-line`, `lax-line-subtle`) are decoration and never the only edge of a control.

### Results

Every pair above was checked in both themes against every surface: 290 pairs.

- **Dark theme:** all pass.
- **Light theme:** all text, button, edge and focus pairs pass. Two status dots fall short of 3:1 on their own tint:

| Pair | Ratio | Needs |
| --- | --- | --- |
| `lax-neutral-dot` on `lax-neutral-bg` | 2.82:1 | 3:1 |
| `lax-warning-dot` on `lax-warning-bg` | 2.43:1 | 3:1 |

The dot is never the only cue: each badge also has a text label at 4.5:1 or more and a shape (ring, dot, check or alert), so the status reads without the dot. The values are recorded as they are in the code; they have not been changed here.

- **Gold** (`brand-accent-gold`) is 2.1:1 on white. It is a print and document colour and is never used in the interface.

Product accents, checked as text and as button fills:

| Pair | Ratio |
| --- | --- |
| `brand-accent-bid` on white | 15.46:1 |
| `brand-accent-bid-on-dark` on the dark page | 9.29:1 |
| `brand-accent-shop` on white | 10.93:1 |
| `brand-accent-shop-on-dark` on the dark page | 9.17:1 |
| `brand-accent-account` on white, and white on it | 5.47:1 |
| `brand-accent-account-on-dark` on the dark page | 9.93:1 |
| obsidian on `brand-accent-account-cta-on-dark` | 8.44:1 |
| `brand-light-cream` on `brand-obsidian` (public ink button) | 18.42:1 |
| `brand-obsidian` on `brand-paper` (public ink button, dark mode) | 19.09:1 |

## Colour is never the only cue

- Links that share the text colour are always underlined.
- Every status has a label and a shape as well as a colour.
- A field in error has a message and an icon as well as a red edge.

## Target size

- On a touch screen (`pointer: coarse`), every control grows to at least **44 by 44px** (`lax-control-lg`), through the kit's `lax-target` rule.
- In the client density on a phone (narrower than `lax-bp-md`, 48rem), controls are 44px tall whatever the pointer (`density-client-control-touch`): clients make fewer, costlier taps.
- Staff controls stay dense (32px) under a mouse at any width, and still grow to 44px on a touch screen.
- On phones and touch screens, text inside fields is 16px so the page does not zoom in on focus.

## Focus

- A **2px ring in the text colour, offset 2px**: `lax-focus` at `lax-focus-width` and `lax-focus-offset`.
- It shows on keyboard focus (`:focus-visible`) and is never removed, hidden or animated.
- Inside rows and cells the ring is drawn inset by the same 2px so it is not clipped.
- Opening a menu, dialog or drawer moves focus into it; closing returns focus to the control that opened it.
- On a failed submit of a form with two or more fields, focus moves to the error summary; each line of the summary moves focus to its field.

## Keyboard

- Everything that works with a pointer works with a keyboard, in a logical order.
- Menus, tabs, segmented controls and radio groups move with the arrow keys; Escape closes any layer.
- Removing a filter chip moves focus to the next chip, or to "Clear all" after the last.

## Screen readers

- Icon-only buttons have an accessible name and a tooltip with the same words.
- Decorative icons are `aria-hidden`.
- Toasts and saved states are announced politely (`role="status"`); errors that block the person use `role="alert"`.
- A busy button keeps its label and sets `aria-busy`.
- Invalid fields set `aria-invalid` and point to their message with `aria-describedby`.

## Motion

Reduced motion is honoured at token level: movement stops, short fades stay. See `Motion.md`.
