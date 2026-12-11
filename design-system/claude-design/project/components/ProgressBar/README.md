# ProgressBar

How far along something is, as a thin bar whose fill slides in on the compositor.

## When to use

- Uploads, lots complete, steps of a checklist. Give `label` unless the words beside it already say the progress.

## States

- Empty, part-way, complete; a started bar shows at least a round dot; moves over lax-motion-enter, not at all under reduced motion.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `role="progressbar"` with values only when labelled; `valueText` for counts ("12 of 40 done").
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ProgressBar`

Source: `packages/ui/src/lax/progress-bar.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ProgressBarProps = {
    /** How full the bar is, 0–100, clamped. Fractions are kept, so the fill lands where a width would. */
    percent: number;
    /**
     * The accessible name ("Lots complete", "Uploading photo.jpg"). Omit it only when the bar
     * repeats progress already stated in words beside it: the bar is then hidden from assistive tech.
     */
    label?: string;
    /** The accessible value when it counts something other than percent: 12 of 40 lots. Otherwise the
        whole percent. */
    valueNow?: number;
    valueMax?: number;
    /** The value in words, when the numbers alone would not say it: "12 of 40 done". */
    valueText?: string;
    /** The track: height, colour and radius. A thin neutral pill by default. */
    className?: string;
    /** The fill's colour (and radius, when the track is not a pill). Ink by default. */
    fillClassName?: string;
    /** The caller's name for the fill's colour ("neutral", "danger"), set as `data-tone` on the fill. */
    tone?: string;
};
/**
 * How far along something is, as a thin bar. The fill is always the track's full width and slides
 * in from the left with `transform`, so it moves on the compositor rather than re-laying out the
 * page as a width animation would (TCM-22; docs/design/motion.md, "Compositor only"). Its leading
 * end keeps its own rounding and the track's rounding clips the other, so it looks exactly like a
 * bar of that width. It moves over the enter duration on the LAX ease-out, and not at all under
 * reduced motion.
 *
 * A bar that has started shows at least as much fill as it is tall. Below that, a translated fill
 * would be clipped on both sides into a thin lens, where a width would have drawn a small pill;
 * holding it at the track's height keeps the first sliver a round dot, as a width would draw it.
 * The track is a size container for that (`100cqh` is its height). Browsers without container
 * units get the plain translate, as `--lax-progress-min` is then never set. The track also
 * isolates its fill, so Safari keeps clipping the moving fill to the track's rounded corners.
 */
export declare function ProgressBar({ percent, label, valueNow, valueMax, valueText, className, fillClassName, tone, }: ProgressBarProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ProgressBar` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
