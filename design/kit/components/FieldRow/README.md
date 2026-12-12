# FieldRow

Fields side by side on one grid, so one field's hint or error never pushes its neighbour's control out of line.

## When to use

- Use wherever fields share a row (first and last name, from and to dates), never a `grid-cols-*` wrapper.
- `columns` 2 to 4, `from` the breakpoint where columns begin (base, sm, md, lg), `gap` in Tailwind steps.

## States

- Layout only. Below `from`, the fields stack.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- No effect on reading order: fields keep their source order.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`FieldRow`

Source: `packages/ui/src/lax/field-row.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export declare const FieldRowContext: React.Context<boolean>;
/** Whether the field is placed in a `FieldRow` (it then draws its parts on the row's grid). */
export declare function useInFieldRow(): boolean;
export type FieldRowProps = {
    /** Columns once the row has room; narrower, the fields stack. Uneven spans: `sm:col-span-2` on a Field's `className`. */
    columns?: 2 | 3 | 4;
    /** The breakpoint where the columns begin; `base` keeps them at every width (a from/to pair). */
    from?: "base" | "sm" | "md" | "lg";
    /** Space between fields in Tailwind steps (2 = 8px, 3 = 12px, 4 = 16px, 5 = 20px, 6 = 24px). */
    gap?: 2 | 3 | 4 | 5 | 6;
    className?: string;
    children: React.ReactNode;
};
/**
 * Fields side by side. Put `Field`s directly inside: their labels, hints, controls and errors
 * share grid rows, so one field's hint or error never pushes its neighbour's control out of line
 * (see field-row.css). Use this, not a `grid-cols-*` wrapper, wherever fields share a row.
 */
export declare function FieldRow({ columns, from, gap, className, children, }: FieldRowProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.FieldRow` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
