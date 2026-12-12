# TokenInput

Several short values in one field, each a chip: email addresses to invite, tags.

## When to use

- A comma, semicolon, space or Enter finishes a value; pasting a list adds each item; Backspace in an empty field takes the last chip back to edit.
- `validate` marks a chip invalid with its reason; `normalise` keeps tokens tidy.

## States

- Default, focus, invalid chip (lax-danger edge, reason as its description), disabled, empty with placeholder.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Each chip's remove button is named "Remove {token}".
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`TokenInput`, `splitTokens`

Source: `packages/ui/src/lax/token-input.tsx`, `packages/ui/src/lax/token-split.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type TokenInputProps = {
    /** The tokens so far, in the order they were added. */
    value: readonly string[];
    onValueChange: (value: string[]) => void;
    /** Why a token is not valid ("Not an email address"), or `null`; invalid chips are marked. */
    validate?: (token: string) => string | null;
    /** How each token is kept: lower-cased emails, trimmed names. */
    normalise?: (token: string) => string;
    placeholder?: string;
    disabled?: boolean;
    /** The remove button's name for a chip: `Remove ${token}` by default. */
    removeLabel?: (token: string) => string;
    id?: string;
    className?: string;
    "aria-label"?: string;
};
/**
 * Several short values in one field, each a chip: email addresses to invite, tags. A comma,
 * semicolon, space or Enter finishes a value; pasting a list adds every item; Backspace in an
 * empty field takes the last chip back into the text so it can be corrected. Duplicates are
 * ignored. An invalid chip is drawn with the danger edge and its reason is its accessible
 * description, so it can be seen, heard and fixed in place.
 */
export declare function TokenInput({ value, onValueChange, validate, normalise, placeholder, disabled, removeLabel, id, className, ...aria }: TokenInputProps): import("react/jsx-runtime").JSX.Element;

/** Characters that finish a token while typing; pasted text is split on any whitespace too. */
export declare const TOKEN_SEPARATOR: RegExp;
/** Splits typed or pasted text into tokens, dropping blanks. */
export declare function splitTokens(text: string): string[];
```

## Preview

Live: the preview mounts `window.LAX.TokenInput` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
