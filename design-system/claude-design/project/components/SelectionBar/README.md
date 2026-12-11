# SelectionBar

The bar that appears while rows of a list are picked: how many, a way to clear the pick, and the actions for all of them.

## When to use

- Bulk actions on a list. It stays in reach at the bottom of the window, above the phone tab bar.
- Give `noun` as singular and plural; the last action is the main one.

## States

- Hidden at count 0; the count is announced when it changes.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The count sits in a polite live region; Clear has a full name ("Clear selection").
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`SelectionBar`

Source: `packages/ui/src/lax/selection-bar.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * The bar that appears while rows of a list are picked: how many, a way to clear the pick, and
 * the actions that apply to all of them. It stays in reach at the bottom of the window (above
 * the phone tab bar) and is announced when the count changes.
 */
export declare function SelectionBar({ count, noun, onClear, children, className, }: {
    /** How many rows are picked; the bar is not shown for none. */
    count: number;
    /** What is picked, singular and plural: ["notification", "notifications"]. */
    noun: readonly [string, string];
    onClear: () => void;
    /** The actions, as buttons; the last is the main one. */
    children: React.ReactNode;
    className?: string;
}): import("react/jsx-runtime").JSX.Element | null;
```

## Preview

Live: the preview mounts `window.LAX.SelectionBar` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
