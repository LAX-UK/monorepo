# PasswordInput

The one password field: the boxed field with its own Show password button and a Caps Lock line.

## When to use

- Every password on every form; each password on a form is revealed on its own.

## States

- As TextInput, plus the reveal button pressed (password showing) and the Caps Lock line while Caps Lock is on.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The reveal button keeps one name ("Show password") and says its state with `aria-pressed`; the Caps Lock line is a polite live region the field points to.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`PasswordInput`

Source: `packages/ui/src/lax/password-input.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type PasswordInputProps = Omit<TextInputProps, "type" | "trailing" | "boxClassName"> & {
    /**
     * Classes for the wrapper that holds the field box and the Caps Lock line (width, margins).
     * Unlike `TextInput`, it does not reach the field box itself, which keeps the kit's look and
     * makes room for the reveal button; `className` still styles the input.
     */
    boxClassName?: string;
};
/**
 * The one password field (CSW-21): the boxed field with its own show and hide button, so each
 * password on a form is revealed on its own. The button is 44px wide and the field's full height,
 * which is 44px on a phone or touch screen. It keeps one name ("Show password") and its pressed
 * state says whether the password is showing, as the hosted sign-in toggle does (WAI-ARIA button
 * pattern); only the icon changes. While Caps Lock is on, a line under the field says so, in a
 * polite live region so it is announced as it appears, and the field points to it. It reads its label, hint and error from the
 * surrounding `Field`, like every other lax control.
 */
export declare const PasswordInput: React.ForwardRefExoticComponent<Omit<TextInputProps, "type" | "trailing" | "boxClassName"> & {
    /**
     * Classes for the wrapper that holds the field box and the Caps Lock line (width, margins).
     * Unlike `TextInput`, it does not reach the field box itself, which keeps the kit's look and
     * makes room for the reveal button; `className` still styles the input.
     */
    boxClassName?: string;
} & React.RefAttributes<HTMLInputElement>>;
```

## Preview

Live: the preview mounts `window.LAX.PasswordInput` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
