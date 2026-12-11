# SearchPalette

Search across the account the person is acting for, from ⌘K, / or the search field in the bar.

## When to use

- Staff tools and the client workspace. The page passes the grouped results, so it decides what a role may see; `scopeNote` says what a narrower search leaves out.

## States

- Recent items before typing, results, loading, no results, error, highlighted option; full screen with a back button on a phone.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- WAI-ARIA combobox: the field controls a listbox; arrows move the active option via `aria-activedescendant`; Enter opens it; Escape closes and returns focus.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`SearchPalette`

Source: `packages/ui/src/lax/search-palette.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type PaletteItem = {
    id: string;
    label: string;
    /** One muted line: "Lot 57 · won · payment overdue". */
    meta?: string;
    /** A 32px thumbnail or a 16px icon before the label. */
    media?: React.ReactNode;
    /** A "Go to" key sequence shown on the right: "g b". */
    shortcut?: string;
};
export type PaletteGroup = {
    id: string;
    label: string;
    items: readonly PaletteItem[];
};
export type SearchPaletteProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    query: string;
    onQueryChange: (query: string) => void;
    /** Names the account searched: "Search Northbank Gallery". */
    placeholder: string;
    /** The results, grouped by type; before typing, the recent items, pages and actions. */
    groups: readonly PaletteGroup[];
    onSelect: (item: PaletteItem) => void;
    /** `loading` while results are on their way; `error` when they could not be fetched. */
    status?: "ready" | "loading" | "error";
    /** Shown when there is nothing to show before typing (a new account). */
    emptyState?: {
        title: string;
        description: string;
    };
    /** What a role's narrower search leaves out, under the results. */
    scopeNote?: React.ReactNode;
};
/**
 * Search across the account the person is acting for, from ⌘K, / or the field in the bar. It
 * follows the WAI-ARIA combobox pattern: the field is a combobox that controls a listbox of
 * grouped options, the arrow keys move the active option (announced through
 * `aria-activedescendant` while focus stays in the field), Enter opens it and Escape closes the
 * palette and returns focus to whatever opened it. The results come in through props, so the
 * page decides what the role may see. On a phone it fills the screen with a back button.
 */
export declare function SearchPalette({ open, onOpenChange, query, onQueryChange, placeholder, groups, onSelect, status, emptyState, scopeNote, }: SearchPaletteProps): import("react/jsx-runtime").JSX.Element;
/** Opens the palette on ⌘K (Ctrl K off a Mac) from anywhere, and on / outside a field. */
export declare function useSearchPaletteShortcut(onOpen: () => void): void;
```

## Preview

Live: the preview mounts `window.LAX.SearchPalette` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
