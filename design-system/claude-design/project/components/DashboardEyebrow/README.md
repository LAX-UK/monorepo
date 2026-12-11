# DashboardEyebrow

The masthead line above a dashboard's h1: the London calendar day, as in "Wednesday 9 December".

## When to use

- Above the one h1 of a dashboard. Pass `date` computed once on the server, never `new Date()` in a client file.

## States

- Static; 12/16 at staff density, 13/16 at client density.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A plain paragraph, not a heading.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`DashboardEyebrow`

Source: `packages/ui/src/lax/dashboard-eyebrow.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type DashboardEyebrowProps = {
    /**
     * The moment whose London calendar day is shown. Compute `now` once per request in the server
     * component (or loader) and pass it down; never call `new Date()` in a client file, because the
     * server and the browser can disagree around midnight and hydration would mismatch. Keep the
     * page dynamic (not statically cached), or the day would be frozen at build or cache time.
     */
    date: Date;
    className?: string;
};
/**
 * The masthead line above a dashboard's `h1`: "Wednesday 9 December", the London day. A quiet
 * label, not a heading, so it is a plain paragraph and the title stays the page's only `h1`.
 * 12/16 in staff density, 13/16 on client pages; both read `data-lax-density` from the shell.
 */
export declare function DashboardEyebrow({ date, className }: DashboardEyebrowProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.DashboardEyebrow` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
