# Checkbox

The LAX checkbox: 16px for staff and 20px for clients, a 4px radius, the 3:1 control edge when empty and an ink fill when on.

## When to use

- Multiple choice, row selection, and agreeing to terms.
- Put it inside a label or a 44px row cell: the visible box is not the touch target.

## States

- Unchecked, checked (check), indeterminate (dash, `checked="indeterminate"`), hover, focus-visible, disabled, invalid (with FieldError).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Radix checkbox with role checkbox; under 24px, so it always needs its label as the target.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Checkbox`

Source: `packages/ui/src/lax/checkbox.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type CheckboxProps = React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>;
/**
 * The LAX checkbox: one build for every list and form. 16px for staff and 20px in the client
 * workspace, a 4px radius, the 3:1 control edge when empty and an ink fill with a check when on
 * (or a dash when `checked="indeterminate"`). The visible box is not the touch target: put it in
 * a row cell or label of 44px, as the list rows do.
 */
export declare const Checkbox: React.ForwardRefExoticComponent<Omit<CheckboxPrimitive.CheckboxProps & React.RefAttributes<HTMLButtonElement>, "ref"> & React.RefAttributes<HTMLButtonElement>>;
```

## Preview

Live: the preview mounts `window.LAX.Checkbox` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
