# Meter

How much of a limit is in use: a thin track with an ink fill that turns warning from 80% and danger when full.

## When to use

- Bidding limits, storage allowances. The label says the figures in words, so the state is never carried by length alone.

## States

- Under 80% (ink), 80% and over (lax-warning-dot), full (lax-danger).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `role="meter"` with its values and label.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Meter`

Source: `packages/ui/src/lax/meter.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type MeterProps = {
    /** 0–100. */
    value: number;
    /** What is measured, with the figures: "£8,000 of £25,000 used". */
    label: string;
    className?: string;
};
/**
 * How much of a limit is in use: a thin track with an ink fill, turning to the warning colour
 * from 80% and the danger colour when it is full, so the state is never carried by length alone
 * (the label says it in words).
 */
export declare function Meter({ value, label, className }: MeterProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Meter` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
