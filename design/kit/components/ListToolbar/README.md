# ListToolbar

The toolbar above every client list, in one order: view tabs, then search with Filter and Sort, then the applied filters.

## When to use

- Every client list (purchases, consignments, invoices). The page owns the filter fields and renders FilterSheet with them.
- On a phone the tabs scroll, search takes its own row and Filter and Sort share the next.
- FilterSheet opens on the right from 768px and from the bottom on a phone, with "Reset all" and "Show results (n)".
- ShowingCount says "Showing 5 of 14" under the list, with "Show more" while there is more.

## States

- Search empty and with a clear button; Filter with a count and expanded; Sort busy; chips with Reset all; sheet open; Showing count loading.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The result count is a polite live region; Filter carries `aria-expanded`; removing a chip moves focus to the next chip, then to Reset all.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ListToolbar`, `ListSearch`, `FilterButton`, `SortMenu`, `FilterChips`, `FilterSheet`, `ShowingCount`

Source: `packages/ui/src/lax/list-toolbar.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ListSearchProps = {
    value: string;
    onValueChange: (value: string) => void;
    /** Names what is searched: "Search by artist, title or reference". */
    placeholder: string;
    /** The field's accessible name; defaults to the placeholder. */
    label?: string;
};
/** The list's search field, with a clear button once there is something to clear. */
export declare function ListSearch({ value, onValueChange, placeholder, label }: ListSearchProps): import("react/jsx-runtime").JSX.Element;
/** Opens the filter sheet; the count says how many filters are applied. */
export declare function FilterButton({ count, onClick, expanded, }: {
    count: number;
    onClick: () => void;
    expanded: boolean;
}): import("react/jsx-runtime").JSX.Element;
export type SortOption<T extends string> = {
    value: T;
    label: string;
};
/** The list's order, as a menu of choices; the button names the current one. */
export declare function SortMenu<T extends string>({ value, onValueChange, options, defaultOpen, autoFocus, busy, }: {
    value: T;
    onValueChange: (value: T) => void;
    options: readonly SortOption<T>[];
    /** Open the menu when it mounts (e.g. it replaces a stand-in that was pressed). */
    defaultOpen?: boolean;
    /** Focus the button when it mounts (e.g. it replaces a stand-in that had focus). */
    autoFocus?: boolean;
    /** The change is being applied. */
    busy?: boolean;
}): import("react/jsx-runtime").JSX.Element;
export type AppliedFilter = {
    id: string;
    /** "Sent by: Lena Fischer". */
    label: string;
};
/**
 * The applied filters as chips, each with its own remove button, then "Reset all". Removing a
 * chip moves focus to the next one, or to "Reset all" after the last, so a keyboard user is never
 * dropped at the top of the page.
 */
export declare function FilterChips({ filters, onRemove, onClearAll, }: {
    filters: readonly AppliedFilter[];
    onRemove: (id: string) => void;
    onClearAll: () => void;
}): import("react/jsx-runtime").JSX.Element | null;
/**
 * The filters, in a sheet: on the right from 768px, from the bottom on a phone. The page owns
 * the fields; the sheet holds them and the two actions. "Show results (n)" applies and closes.
 */
export declare function FilterSheet({ open, onOpenChange, children, resultCount, onApply, onClear, }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: React.ReactNode;
    /** How many records the chosen filters match, when known. */
    resultCount?: number;
    onApply: () => void;
    onClear: () => void;
}): import("react/jsx-runtime").JSX.Element;
/** "Showing 5 of 14" under a list, with "Show more" while there is more. */
export declare function ShowingCount({ shown, total, onShowMore, loading, }: {
    shown: number;
    total: number;
    onShowMore?: () => void;
    loading?: boolean;
}): import("react/jsx-runtime").JSX.Element | null;
export type ListToolbarProps = {
    /** The list's views, as links with counts. */
    tabs?: {
        items: readonly TabNavItem[];
        activeId: string;
        label: string;
        Link: LinkComponent;
        /** See `TabNav`: a short fixed set of views may scroll instead of folding into "More". */
        overflow?: "menu" | "scroll";
    };
    search?: ListSearchProps;
    /** The filter button opens the sheet; the page renders `FilterSheet` with its fields. */
    filter?: {
        count: number;
        open: boolean;
        onOpenChange: (open: boolean) => void;
    };
    /** The sort menu, rendered by the page so its value type is its own. */
    sort?: React.ReactNode;
    /** The applied filters; shown as chips under the controls. */
    chips?: React.ComponentProps<typeof FilterChips>;
    className?: string;
};
/**
 * The toolbar above every client list, in one order: tabs, then search with Filter and Sort,
 * then the applied filters. On a phone the tabs scroll sideways, search takes its own row and
 * Filter and Sort share the next.
 */
export declare function ListToolbar({ tabs, search, filter, sort, chips, className }: ListToolbarProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ListToolbar` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
