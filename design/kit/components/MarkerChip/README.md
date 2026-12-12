# MarkerChip

A small neutral outlined chip that says where something happens ("Bidding on ATG"); never a status.

## When to use

- Beside a sale or lot to say where bidding takes place. Outlined, never filled, never a status colour, so it cannot be read as a second status.

## States

- Static; `outbound` draws the arrow for another site.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The arrow is decoration; the words carry the meaning.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`MarkerChip`

Source: `packages/ui/src/lax/marker-chip.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * A small neutral outlined chip that says where something happens ("Bidding on ATG"). It is not a
 * state: it is outlined, never filled, and never takes a status colour, so it cannot be read as a
 * second status pill beside the state pill. The words are the caller's.
 */
export declare function MarkerChip({ children, outbound, className, }: {
    children: string;
    /** The place is another site: draws the arrow, which is decoration (the words carry the meaning). */
    outbound?: boolean;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.MarkerChip` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
