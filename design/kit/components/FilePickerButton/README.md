# FilePickerButton

A kit button that opens the file chooser; the native file input stays hidden inside, so pages never draw one.

## When to use

- Uploading documents and photos: "Add photos", "Upload passport".
- Takes the Button variants, sizes, icon and `disabledReason`; `accept` and `multiple` go to the hidden input.

## States

- As Button, including disabled with a reason (the chooser does not open) and loading while a file uploads.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The visible control is a real button; the input is hidden from the tab order.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`FilePickerButton`

Source: `packages/ui/src/lax/file-picker-button.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type FilePickerButtonProps = Omit<ButtonProps, "onClick" | "type" | "asChild"> & {
    /** Called with the chosen files; the same file can be chosen again afterwards. */
    onFiles: (files: File[]) => void;
    /** Accepted media types, e.g. "application/pdf,image/jpeg". */
    accept?: string;
    multiple?: boolean;
};
/**
 * A LAX button that opens the file chooser: the native file input stays hidden inside, so pages
 * never draw one. Takes the button's look, icon and `disabledReason` (the chooser does not open
 * while a reason is given).
 */
export declare function FilePickerButton({ onFiles, accept, multiple, disabledReason, disabled, children, ...button }: FilePickerButtonProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.FilePickerButton` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
