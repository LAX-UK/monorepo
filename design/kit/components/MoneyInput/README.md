# MoneyInput

The one amount field: a leading "£", the decimal keypad on phones, and whole pence for the form.

## When to use

- Every amount: maximum bids, reserves, prices, refunds.
- Reads money the way people write it ("5,000", "£5,000", "5000.50"); tidied to two decimals on blur. Figures are tabular.

## States

- As TextInput: default, focus, invalid, disabled, read-only; empty (value null).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The "£" is decorative (`aria-hidden`); the Field label names the currency where it matters.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`MoneyInput`

Source: `packages/ui/src/lax/money-input.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type MoneyInputProps = Omit<TextInputProps, "value" | "defaultValue" | "onChange" | "type" | "leading" | "inputMode"> & {
    /** Whole pence, or null when empty or not yet a valid amount. */
    value: number | null;
    /**
     * Called on each edit with the pence, and the parse result, which tells an empty field from one
     * that does not read as an amount (an optional amount left empty is not an error).
     */
    onValueChange: (pence: number | null, parsed: ParsedPence) => void;
    /** Classes for the leading "£", e.g. a staff muted colour. */
    currencyClassName?: string;
};
/**
 * The one amount field (CSW-12): a leading "£", the decimal keypad on phones, and whole pence for
 * the form. Typing reads the way people write money, "5,000", "£5,000" or "5000.50", so a comma
 * never cuts an amount short. The text stays exactly as typed while the field has focus and is
 * tidied to two decimals on blur, so typing is never fought. Figures are tabular, so a column of
 * amounts lines up. It reads its label, hint and error from the surrounding `Field`.
 */
export declare const MoneyInput: React.ForwardRefExoticComponent<Omit<TextInputProps, "leading" | "defaultValue" | "inputMode" | "onChange" | "type" | "value"> & {
    /** Whole pence, or null when empty or not yet a valid amount. */
    value: number | null;
    /**
     * Called on each edit with the pence, and the parse result, which tells an empty field from one
     * that does not read as an amount (an optional amount left empty is not an error).
     */
    onValueChange: (pence: number | null, parsed: ParsedPence) => void;
    /** Classes for the leading "£", e.g. a staff muted colour. */
    currencyClassName?: string;
} & React.RefAttributes<HTMLInputElement>>;
```

## Preview

Live: the preview mounts `window.LAX.MoneyInput` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
