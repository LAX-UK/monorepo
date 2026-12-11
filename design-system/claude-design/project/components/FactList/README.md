# FactList

A short list of labelled facts as a valid description list, label beside value from 448px and above it below that.

## When to use

- Catalogue details, terms and summaries that are read, not scanned. For dense staff records use the staff patterns.

## States

- Static; hairlines between rows.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Every row is a `div` holding one `dt` and one `dd`.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`FactList`

Source: `packages/ui/src/lax/fact-list.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type Fact = {
    label: string;
    value: React.ReactNode;
};
/**
 * A short list of labelled facts, as a valid description list: every row is a `div` holding one
 * `dt` and one `dd`. The label sits beside the value from 448px up and above it below that, with a
 * hairline between rows. For catalogue details, terms and summaries that are read, not scanned.
 */
export declare function FactList({ facts, className, }: {
    facts: readonly Fact[];
    className?: string;
}): import("react/jsx-runtime").JSX.Element | null;
```

## Preview

Live: the preview mounts `window.LAX.FactList` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
