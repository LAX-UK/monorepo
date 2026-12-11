# SortButton

The sort trigger: a secondary button naming the current order, which SortMenu opens a menu from.

## When to use

- Use SortMenu in lists; SortButton is its trigger, exported for a stand-in drawn before the menu loads.

## States

- As the secondary Button: default, hover, focus-visible, pressed, open.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Names the current order in its label.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`SortButton`

Source: `packages/ui/src/lax/sort-button.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/** The sort trigger: a secondary button naming the current order. `SortMenu` opens a menu from it. */
export declare const SortButton: React.ForwardRefExoticComponent<Omit<Omit<React.ButtonHTMLAttributes<HTMLButtonElement> & import("class-variance-authority").VariantProps<(props?: ({
    variant?: "link" | "primary" | "secondary" | "ghost" | "danger" | "danger-secondary" | null | undefined;
    size?: "lg" | "sm" | "md" | "icon-xs" | "icon-sm" | "icon-md" | "icon-lg" | null | undefined;
} & import("class-variance-authority/types").ClassProp) | undefined) => string> & {
    asChild?: boolean;
    loading?: boolean;
    icon?: React.ReactNode;
    disabledReason?: string;
} & React.RefAttributes<HTMLButtonElement>, "children" | "icon"> & {
    label?: string | undefined;
}, "ref"> & React.RefAttributes<HTMLButtonElement>>;
```

## Preview

Live: the preview mounts `window.LAX.SortButton` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
