# Sparkline

A small ink line chart of a recent series for a metric cell: a 1.5px line, a soft fill and the latest point marked.

## When to use

- Inside MetricCell. Real data only; fewer than two points renders nothing so a metric without history keeps its space.

## States

- Drawn, loading (SparklineSkeleton).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Decorative; the cell states the number and its change in words.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Sparkline`, `SparklineSkeleton`, `sparklinePoints`

Source: `packages/ui/src/lax/sparkline.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type MetricTone = "neutral" | "positive" | "attention" | "critical";
/** The points of the line, scaled to the box. Zero sits on the baseline unless values go below it. */
export declare function sparklinePoints(values: readonly number[], width: number, height: number): Array<[number, number]>;
/**
 * A small line chart of a recent series, for a metric cell: a 1.5px line, a soft fill under it and
 * the latest point marked, all in ink. A metric's tone is not drawn here: the cell shows it on the
 * change chip, the icon and the top bar, and says it in words. Decorative; the cell states the
 * number and its change in words.
 * Renders nothing for fewer than two points, so a metric without history keeps its space.
 */
export declare function Sparkline({ values, width, height, className, }: {
    values: readonly number[];
    width?: number;
    height?: number;
    className?: string;
}): import("react/jsx-runtime").JSX.Element | null;
/** The sparkline's placeholder while numbers load: the same box, a wave on the shared skeleton. */
export declare function SparklineSkeleton({ width, height, className, }: {
    width?: number;
    height?: number;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Sparkline` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
