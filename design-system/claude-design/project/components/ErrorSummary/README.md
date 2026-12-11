# ErrorSummary

What to fix after a failed submit, at the top of a form of two or more fields: the danger notice with one link per invalid field.

## When to use

- Forms with two or more fields, together with each field's inline error (same words). One-field forms show the inline error only.
- Keep it mounted; it renders nothing without errors. Change `focusKey` once per failed submit.

## States

- Hidden (no errors), shown (danger notice), link hover and focus.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `role="alert"`; takes focus on each failed submit; each line moves focus to its field.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ErrorSummary`

Source: `packages/ui/src/lax/error-summary.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ErrorSummaryItem = {
    /** The id of the invalid control, so the line can move focus to it. */
    fieldId: string;
    /** The same sentence the field shows under itself. */
    message: string;
};
export type ErrorSummaryProps = {
    errors: readonly ErrorSummaryItem[];
    title?: string;
    /**
     * Changes once per failed submit (a submit counter). Focus moves to the summary only when the
     * key changes, so errors that clear while the person fixes fields never pull focus away. Keep
     * the summary mounted: it renders nothing without errors and remembers the last key.
     */
    focusKey?: string | number;
    className?: string;
};
/**
 * What to fix after a failed submit, at the top of the form: the danger notice with one link per
 * invalid field. It takes focus on each failed submit, so keyboard and screen reader users land on
 * it, and each line moves focus to its field. Messages match the inline errors word for word.
 */
export declare const ErrorSummary: React.ForwardRefExoticComponent<ErrorSummaryProps & React.RefAttributes<HTMLDivElement>>;
```

## Preview

Live: the preview mounts `window.LAX.ErrorSummary` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
