# Count

A small count pill beside a tab or nav label: neutral, or `attention` (filled in ink) for work waiting on the reader.

## When to use

- Beside tab labels and nav items. Give `label` so the number is spoken with its meaning ("3 waiting").

## States

- Neutral, attention; large numbers are shortened by formatCount.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The label is read after the number.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Count`, `formatCount`

Source: `packages/ui/src/lax/count-badge.tsx`, `packages/ui/src/lax/count.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type CountTone = "neutral" | "attention";
export declare function Count({ value, tone, label, className, }: {
    value: number;
    tone?: CountTone;
    /** Read after the number by assistive technology: "3 waiting". */
    label?: string;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;

/**
 * A count in full ("1,284"); above 99,999 in compact form ("312k", "1m") so a tab keeps its size.
 * The compact form is built here rather than with Intl's compact notation, whose suffix differs
 * between ICU versions ("128K" on some servers, "128k" in browsers) and broke hydration.
 */
export declare function formatCount(value: number): string;
```

## Preview

Live: the preview mounts `window.LAX.Count` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
