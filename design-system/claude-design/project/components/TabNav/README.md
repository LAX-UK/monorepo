# TabNav

Page-level tabs that are links (record sections and list views), with an ink underline under the current one.

## When to use

- Each tab is its own address. Tabs that do not fit go into "More" (`overflow="menu"`), or a short fixed set scrolls (`"scroll"`).
- SecondaryTabNav is the quieter row of pages inside one tab; the current one sits on a selected fill, not an underline.
- For panels that switch in place use Tabs; for two to four view settings use SegmentedControl.

## States

- Current (ink underline, `aria-current="page"`), hover, focus-visible, with Count (neutral or attention).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A `<nav>` named by `label`; counts carry a spoken label ("2 to pay").
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`TabNav`, `OverflowTabs`, `SecondaryTabNav`

Source: `packages/ui/src/lax/tabs.tsx`, `packages/ui/src/lax/count-badge.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export { Count, type CountTone };
export type TabNavItem = {
    id: string;
    label: string;
    href: string;
    count?: number;
    /** `attention` fills the count in ink, for work waiting on the reader. */
    countTone?: CountTone;
    /** What the count means, for assistive technology ("waiting"). */
    countLabel?: string;
    /**
     * Marks the item that is current. `page` (the default) is the page being viewed; `true` is the
     * section in view on a page of in-page links.
     */
    currentKind?: "page" | "true";
    /** For in-page links that scroll to a section instead of navigating. */
    onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};
/**
 * Page-level tabs that are links (record sections): each is a real URL, so it can be opened in a
 * new tab and the back button works. The same tabs as a list's views, with a hairline under the
 * row; at narrow widths the tabs that do not fit go into "More".
 */
export declare function TabNav({ items, activeId, label, Link, overflow, className, }: {
    items: readonly TabNavItem[];
    activeId: string;
    label: string;
    Link: LinkComponent;
    /**
     * What happens when the tabs don't fit: `menu` moves the rest into "More"; `scroll` keeps a
     * short, fixed set of views in one row that scrolls sideways, with a fade at the edge.
     */
    overflow?: "menu" | "scroll";
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * Tabs that are links, on one line, in sentence case, with an ink underline under the current
 * one and the same `Count` beside any label that has one. When they do not fit, the ones that do
 * not go into a "More" menu instead of scrolling out of sight; the current tab always stays.
 * List views (`DataViews`) and record sections (`TabNav`) both use it, so tabs look and behave
 * the same everywhere.
 */
export declare function OverflowTabs({ tabs, currentId, Link, label, }: {
    tabs: readonly TabNavItem[];
    currentId: string | null;
    Link: LinkComponent;
    /** The navigation's accessible name: "Views", "Payout sections". */
    label: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * The pages inside one record tab, as a quieter row of links under it: a sale's "Bidders" tab
 * holds Registrations and Telephone bookings. Each is a real URL. The current one sits on a
 * selected fill rather than an underline, so the two levels never read as one row. A group holds
 * two or three pages, which fit at 375px; a longer row scrolls sideways rather than wrapping.
 */
export declare function SecondaryTabNav({ items, activeId, label, Link, className, }: {
    items: readonly TabNavItem[];
    activeId: string;
    label: string;
    Link: LinkComponent;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
export type SegmentOption<T extends string> = {
    value: T;
    label: string;
    /** Icon-only segments must still pass a label; it becomes the accessible name. */
    icon?: React.ReactNode;
    iconOnly?: boolean;
};
/**
 * Two to four mutually exclusive choices in one control (density, period, layout). The selected
 * segment lifts onto the surface; the track is sunken.
 */
export declare function SegmentedControl<T extends string>({ value, onValueChange, options, label, size, disabled, className, }: {
    value: T;
    onValueChange: (value: T) => void;
    options: readonly SegmentOption<T>[];
    label: string;
    size?: "sm" | "md";
    disabled?: boolean;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
export type SegmentLink = {
    id: string;
    label: string;
    href: string;
    /** Shown in a `Count` after the label; omit when it is not known. */
    count?: number;
    /** Read after the count: "lots". */
    countLabel?: string;
    /** Drawn before the label (e.g. a live dot); decorative. */
    leading?: React.ReactNode;
};
/**
 * `SegmentedControl` for choices that navigate: the same track and segments, each one a link. The
 * current one is `aria-current="page"` and lifts onto the surface. When the segments do not fit
 * (a phone), the row scrolls sideways.
 */
export declare function SegmentedLinks({ items, activeId, label, Link, size, scroll, onSelect, className, }: {
    items: readonly SegmentLink[];
    activeId: string;
    /** Names the group of choices: "Lot status". */
    label: string;
    /** The app's link component (e.g. `next/link`) for client-side navigation. */
    Link: React.ElementType;
    size?: "sm" | "md";
    /** Passed to the link component (`false` keeps the scroll position on navigation). */
    scroll?: boolean;
    onSelect?: () => void;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;

export type CountTone = "neutral" | "attention";
export declare function Count({ value, tone, label, className, }: {
    value: number;
    tone?: CountTone;
    /** Read after the number by assistive technology: "3 waiting". */
    label?: string;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.TabNav` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
