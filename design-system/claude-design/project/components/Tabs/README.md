# Tabs

Tabs that switch a panel in place, with no address change: a tablist with one tabpanel each.

## When to use

- Peer content the reader switches between on one page (live sales side by side). Each tab may carry a small `detail` line.
- Every panel is rendered and stacked, so the region keeps the tallest height and nothing moves.

## States

- Selected, hover, focus-visible; the row scrolls with an edge fade when the tabs do not fit; `trailing` stays in view.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Full tablist / tab / tabpanel semantics; arrow keys, Home and End with one tab stop; inactive panels are inert.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Tabs`

Source: `packages/ui/src/lax/tab-panels.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type TabPanelItem = {
    id: string;
    /** The tab's first line, in the tab text style. */
    label: React.ReactNode;
    /** An optional second line: small, muted, tabular (a close time, a count). */
    detail?: React.ReactNode;
    /** The accessible name when it differs from the visible text. */
    name?: string;
    panel: React.ReactNode;
};
/**
 * Tabs that switch a panel in place, with no URL change: a tablist of tabs and one tabpanel
 * each. Arrow keys, Home and End move between tabs (one tab stop, roving focus). Every panel is
 * rendered and stacked in one cell, so the region keeps the height of the tallest and nothing
 * moves when the tab changes; inactive panels are inert and hidden from assistive technology.
 * The row scrolls sideways when the tabs do not fit, with a fade at the edge while more remain;
 * `trailing` (a link such as "All live sales") stays in view beside the tabs, never scrolled away.
 *
 * Use `TabNav` when each tab is its own page and URL, and `SegmentedControl` for two to four
 * short options that change a view setting. Use `Tabs` when the choices are peer content that the
 * reader switches between on one page.
 */
export declare function Tabs({ items, value, onValueChange, label, trailing, className, barClassName, }: {
    items: readonly TabPanelItem[];
    value: string;
    onValueChange: (id: string) => void;
    /** Accessible name of the tablist. */
    label: string;
    trailing?: React.ReactNode;
    className?: string;
    /** Added to the row of tabs only, to line it up with a page shell the panels must escape. */
    barClassName?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Tabs` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
