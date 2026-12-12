# Skeleton

A loading placeholder: hidden for the first 150ms, so a fast load shows nothing, then one opacity pulse every 1.6s.

## When to use

- Hold the shape of content that is on its way: a row, a card, a figure. Size it with classes to the final layout.

## States

- Waiting (invisible for lax-motion-skeleton-delay), pulsing (lax-motion-pulse on lax-ease-pulse), static under reduced motion.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `aria-hidden`; announce loading elsewhere when it matters.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Skeleton`

Source: `packages/ui/src/lax/skeleton.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/** A placeholder bar at the final size of what is loading; hidden from assistive technology. */
export declare function Skeleton({ className }: {
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Skeleton` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
