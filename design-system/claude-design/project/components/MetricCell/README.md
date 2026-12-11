# MetricCell

One number in a metric strip or a record's stat grid: label over value, with an optional change chip and sparkline.

## When to use

- Dashboards and record summaries. Values are formatted in full ("£1,250.00", never "£1.2k"); a missing value shows `emptyText`, never a zero or a blank.
- `tone` (positive, attention, critical) colours the icon, a top accent and the change chip, and is spoken; the trend line stays ink.
- With `href` the whole cell links to the records behind the number. Figures are Montserrat semibold: 20px staff (24px `display`), up to 28px client.

## States

- Default, with change and trend, attention, empty, loading (MetricCellSkeleton), hover/pressed/focus as a link.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The change is written out in words ("up 12% vs previous 30 days"); the sparkline is decorative.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`MetricCell`, `MetricDelta`, `MetricCellSkeleton`, `isLongMetricValue`, `metricChange`

Source: `packages/ui/src/lax/metric-cell.tsx`, `packages/ui/src/lax/metric-change.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type { MetricTone } from "./sparkline.js";
export type MetricComparison = {
    /** The change, formatted: "12%". Shown in the chip beside the trend. */
    text: string;
    direction: "up" | "down" | "flat";
    /** Whether the change is good news. The arrow carries the direction; colour only backs it up. */
    tone?: "positive" | "negative" | "neutral";
    /** What the change is measured against: "vs previous 30 days". Spoken, and shown on hover. */
    basis?: string;
};
export type Metric = {
    id: string;
    label: string;
    /** Already formatted, in full: "£1,250.00", never "£1.2k". Null when unknown: shows "—". */
    value: React.ReactNode | null;
    /**
     * What a missing value means, in words: "Nothing sold yet this year". Shown instead of the
     * dash, so a figure with no data never reads as a zero or a blank.
     */
    emptyText?: string;
    /** A 14px icon before the label, drawn in the metric's tone. */
    icon?: React.ReactNode;
    /**
     * What the number means for the person reading it: `attention` and `critical` mark work waiting
     * or something wrong, `positive` good news. Colours the icon and a top accent, and is spoken for `attention` and `critical`;
     * the trend line stays in ink.
     */
    tone?: MetricTone;
    comparison?: MetricComparison;
    /** A recent series behind the number, oldest first (e.g. one value a day). Real data only. */
    trend?: readonly number[];
    /** What the trend counts, shown on hover: "Lots ended each day, last 30 days". */
    trendLabel?: string;
    /** The list filtered to the records behind the number; the whole cell becomes the link. */
    href?: string;
};
/** A record page adds a short context line under the value. */
export type MetricCellItem = Metric & {
    /** "3 need photos", "Incl. buyer's premium". */
    hint?: React.ReactNode;
    hintTone?: "neutral" | "positive" | "negative";
};
/**
 * The figure's size step. Montserrat figures are wide (about 6.65px per px of size for
 * "£261,900.00"), so every step starts small and grows only when its cell has room for the
 * figure plus the padding the cell actually has, so the figure is never wider than its room, even
 * two across at 375px. Staff cells pad 16px a side. Client cells pad 16px on phones and 24px from
 * 640px up, and their steps follow it. `display` (24px) is for the staff Overview strip only;
 * record pages and lists keep `default` (20px). Client pages grow on to 28px.
 */
export type MetricFigureSize = "default" | "display";
export declare function isLongMetricValue(value: React.ReactNode | null | undefined): boolean;
/** The change as a chip: arrow and figure on a tinted ground, with the full sentence spoken. */
export declare function MetricDelta({ comparison, className, }: {
    comparison: MetricComparison;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * One number in a metric strip, a record's stat grid or the client's "At a glance" figures. The label (with an optional icon) sits over
 * the value; when there is a change or a trend they sit on the right, the chip above a small line
 * chart. Narrow cells (phones, four across a sidebar layout) stack the chip under the value and
 * drop the chart, so a number is never squeezed. With `href` the whole cell links to the list
 * behind the number. The figure is Montserrat semibold: 20px in staff cells (24px for the Overview
 * strip) and up to 28px in the client workspace, where the cell has 20px by 24px of padding
 * since it is the only figure surface clients see.
 */
export declare function MetricCell({ item, Link, size, className, }: {
    item: MetricCellItem;
    Link?: LinkComponent | undefined;
    size?: MetricFigureSize;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
/** A metric cell's placeholder at its final size, including the trend's box. */
export declare function MetricCellSkeleton({ trend, size, }: {
    trend?: boolean;
    size?: MetricFigureSize;
}): import("react/jsx-runtime").JSX.Element;

/**
 * The change between two periods as a metric comparison: "12%" up or down, toned by whether a rise
 * is good news. Returns nothing when there is no earlier figure to compare with, since a change
 * from zero has no meaningful percentage.
 */
export declare function metricChange({ current, prior, basis, rise, }: {
    current: number;
    prior: number;
    /** "vs previous 30 days". */
    basis: string;
    /** Whether a rise is good news (`good`), bad news (`bad`) or neither. */
    rise?: "good" | "bad" | "neutral";
}): MetricComparison | undefined;
```

## Preview

Live: the preview mounts `window.LAX.MetricCell` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
