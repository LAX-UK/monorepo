# FilterChip

Filter chips: a toggle or menu trigger (FilterChip), a chip that navigates (FilterChipLink) and an applied filter with its remove control (RemovableFilterChip).

## When to use

- Quick filters above a list or grid. `layout="pill"` for a wrapping set, `"row"` for a scrolling row.
- Use FilterChipLink when each choice is its own address; the current one is `aria-current="page"`.
- RemovableFilterChip shows a filter that is on, as one target that removes it ("Remove Paintings").

## States

- Default, hover, focus-visible, pressed, selected (ink edge, lax-selected fill, bolder label), unavailable (dashed and quiet, never an opacity fade, cannot be pressed), pending (stays in place, `aria-busy`), menu (trailing chevron).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A toggle chip uses `aria-pressed`; a link chip `aria-current`; an unavailable link chip is not a link.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`FilterChip`, `FilterChipLink`, `RemovableFilterChip`, `filterChipClass`

Source: `packages/ui/src/lax/filter-chip.tsx`, `packages/ui/src/lax/filter-chip-class.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type FilterChipProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & ChipState & {
    layout?: ChipLayout;
    /** Opens a menu: draws the trailing chevron. The menu trigger supplies `aria-haspopup`. */
    menu?: boolean;
    /** The change is being applied: the chip stays in place, announces it and ignores presses. */
    pending?: boolean;
};
/** A button chip: a toggle, or the trigger of a menu. */
export declare const FilterChip: React.ForwardRefExoticComponent<Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & ChipState & {
    layout?: ChipLayout;
    /** Opens a menu: draws the trailing chevron. The menu trigger supplies `aria-haspopup`. */
    menu?: boolean;
    /** The change is being applied: the chip stays in place, announces it and ignores presses. */
    pending?: boolean;
} & React.RefAttributes<HTMLButtonElement>>;
export type FilterChipLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "aria-current"> & ChipState & {
    href: string;
    layout?: ChipLayout;
    /** The app's link component (e.g. `next/link`) for client-side navigation. */
    Link?: React.ElementType;
    scroll?: boolean;
    prefetch?: boolean;
};
/**
 * A chip that navigates. The selected one is `aria-current="page"` (and never `aria-pressed`);
 * an unavailable one is a plain, non-interactive element, not a link to nowhere.
 */
export declare function FilterChipLink({ href, selected, unavailable, layout, Link, className, children, ...anchor }: FilterChipLinkProps): import("react/jsx-runtime").JSX.Element;
type RemovableBase = {
    /** The applied filter, e.g. "Paintings". The control is named "Remove Paintings". */
    label: string;
    className?: string;
};
export type RemovableFilterChipProps = RemovableBase & ({
    onRemove: () => void;
    href?: never;
    Link?: never;
    scroll?: never;
    pending?: boolean;
} | {
    href: string;
    Link?: React.ElementType;
    scroll?: boolean;
    onRemove?: never;
    pending?: never;
});
/** An applied filter: the label and a trailing X, one target that removes it. */
export declare function RemovableFilterChip(props: RemovableFilterChipProps): import("react/jsx-runtime").JSX.Element;
export {};

/**
 * The filter chip look as a class list. A plain module, so a server component or a link the
 * caller renders itself (e.g. `FilterRow`) can use it; `FilterChip` and its siblings draw with it.
 */
export type ChipState = {
    /** The choice that is on. */
    selected?: boolean | undefined;
    /** The choice has no results; shown dashed and quiet, and cannot be pressed. */
    unavailable?: boolean | undefined;
};
export type ChipLayout = "pill" | "row";
export declare function filterChipClass({ selected, unavailable, layout, }: ChipState & {
    layout?: ChipLayout;
}): string;
```

## Preview

Live: the preview mounts `window.LAX.FilterChip` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
