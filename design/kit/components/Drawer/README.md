# Drawer

A full-height panel from the left or right edge, at every width: a navigation menu or a panel of options.

## When to use

- Account menus and navigation drawers. Unlike Dialog it takes a header the caller lays out, and the whole drawer scrolls with the footer at the bottom.

## States

- Open and closed motion (slides over lax-motion-panel), with the lax-scrim backdrop.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Radix dialog: focus trap, Escape and the scrim close, scroll lock; the header must hold a DrawerTitle.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Drawer`, `DrawerTitle`, `DrawerDescription`

Source: `packages/ui/src/lax/drawer.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type DrawerSide = "left" | "right";
export type DrawerProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The edge the drawer slides from, at every width. */
    side?: DrawerSide;
    /**
     * The control that opens the drawer, rendered as-is. It is wired as the dialog's trigger, so it
     * carries `aria-controls`, `aria-expanded` and `aria-haspopup="dialog"`.
     */
    trigger?: React.ReactElement;
    /**
     * The top of the drawer. It must hold a `DrawerTitle`, which names the dialog, and may hold a
     * `DrawerDescription`, which describes it.
     */
    header: React.ReactNode;
    /** The body, laid out by the drawer's column gap. It scrolls with the drawer. */
    children?: React.ReactNode;
    /** Pinned to the bottom of the drawer when the content is shorter than the screen. */
    footer?: React.ReactNode;
    /** A Close button in the top-right corner, after the footer in focus order. */
    showClose?: boolean;
    closeLabel?: string;
    /** The drawer's width, as a width class. */
    widthClassName?: string;
    /**
     * The panel's surface classes (background, border colour, shadow, spacing), for a product that
     * paints its chrome with its own surface tokens. Merged over the kit's.
     */
    className?: string;
    /** The scrim's colour classes, for the same reason. Merged over the kit's. */
    overlayClassName?: string;
};
/**
 * A full-height panel from the left or right edge, at every width: a navigation menu or a panel
 * of options. Unlike `Dialog` it takes a header the caller lays out (an avatar beside a name), and
 * the body is not a separate scroll region: the whole drawer scrolls and the footer sits at the
 * bottom. Radix gives it the dialog role, a focus trap, Escape and the scrim to close, and the
 * scroll lock; focus goes back to whatever opened it, a frame late when that is inside a region
 * that was inert while the drawer was open (a phone tab bar).
 */
export declare function Drawer({ open, onOpenChange, side, trigger, header, children, footer, showClose, closeLabel, widthClassName, className, overlayClassName, }: DrawerProps): import("react/jsx-runtime").JSX.Element;
/** Names the drawer; place it in the header. */
export declare const DrawerTitle: React.ForwardRefExoticComponent<Omit<DialogPrimitive.DialogTitleProps & React.RefAttributes<HTMLHeadingElement>, "ref"> & React.RefAttributes<HTMLHeadingElement>>;
/** Describes the drawer under its title; place it in the header. */
export declare const DrawerDescription: React.ForwardRefExoticComponent<Omit<DialogPrimitive.DialogDescriptionProps & React.RefAttributes<HTMLParagraphElement>, "ref"> & React.RefAttributes<HTMLParagraphElement>>;
```

## Preview

Live: the preview mounts `window.LAX.Drawer` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
