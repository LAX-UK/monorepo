# NativeSelect

A choose-one field with the platform's own picker, in the shared field box so it lines up with text inputs.

## When to use

- Filters and short lists. A long list that needs search wants a picker.
- For a few values chosen from a button ("All roles"), use SelectMenu.

## States

- As TextInput: default, hover, focus, invalid, disabled; read-only shows the chosen label as text.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A native `<select>`: a wheel on phones, a list on computers; `lax-target` grows it to 44px on touch.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`NativeSelect`

Source: `packages/ui/src/lax/native-select.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type NativeSelectOption<T extends string> = {
    value: T;
    label: string;
};
export type NativeSelectProps<T extends string> = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "children"> & {
    value: T;
    onValueChange: (value: T) => void;
    options: readonly NativeSelectOption<T>[];
};
/**
 * A choose-one field with the platform's own picker: a wheel on a phone, a list on a computer.
 * It sits in the shared field box, so it lines up with text inputs, and reads its label, hint
 * and error from the surrounding `Field`. Use it for filters and short lists; a long list with
 * search wants a picker.
 */
export declare function NativeSelect<T extends string>({ value, onValueChange, options, id, disabled, className, ...props }: NativeSelectProps<T>): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.NativeSelect` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
