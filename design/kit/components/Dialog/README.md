# Dialog

One dialog for the client workspace and the staff tools: a focused task over the page, a bottom sheet on a phone.

## When to use

- A short task that needs the person's full attention: confirm a maximum bid, edit an address.
- `footer` holds Cancel (DialogClose) then the one primary, right-aligned on a hairline; `footerLayout="stacked"` stacks long labels on a phone.
- `placement="side"` is a 400px sheet on the right (filters). Widths from 768px: 520 default, 640 wide, 768 xl, 1024 2xl.

## States

- Open and closed motion (lax-motion-panel / panel-exit on lax-ease-out; a fade only under reduced motion). The title and footer stay put while a tall body scrolls.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Radix dialog: focus trap, Escape closes, labelled by its title, focus returns to the opener.
- The preview opens with the dialog shown; while it is open the theme switch above is covered: press Escape to reach it.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Dialog`, `DialogClose`

Source: `packages/ui/src/lax/dialog.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type DialogPlacement = "center" | "side";
/** Centred dialog widths from 768px: 520px by default, 640 wide, 768 xl, 1024 2xl. */
export type DialogSize = "default" | "wide" | "xl" | "2xl";
export type DialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    /** One or two sentences under the title; read as the dialog's description. */
    description?: React.ReactNode;
    children?: React.ReactNode;
    /** The actions, right-aligned on a hairline: Cancel, then the one primary. */
    footer?: React.ReactNode;
    /**
     * `stacked` puts the footer's buttons one under another on a phone, the last (the primary) on
     * top at full width, so a long label such as "Confirm maximum of £125,000" keeps its padding.
     */
    footerLayout?: "row" | "stacked";
    /**
     * `center` is a dialog (520px, or 640px with `wide`); `side` is a sheet on the right (400px),
     * for filters. On a phone both become a bottom sheet with a grab handle.
     */
    placement?: DialogPlacement;
    wide?: boolean;
    /**
     * A width for a centred dialog that needs more than `wide`, such as media beside text. Wins
     * over `wide`.
     */
    size?: DialogSize;
    /**
     * The children fill the dialog edge to edge and lay themselves out (an image beside text).
     * The title and description are then read aloud only, and Close floats over the top right
     * corner instead of sitting in a header.
     */
    bleed?: boolean;
    /** Where focus lands on opening; by default the first focusable element. */
    initialFocusRef?: React.RefObject<HTMLElement | null>;
    /**
     * Where focus goes on closing when the control that opened the dialog is gone (a button that
     * the action just replaced). Without it focus would fall back to the page.
     */
    returnFocusFallback?: () => HTMLElement | null;
};
/**
 * One dialog for the client workspace and the staff tools, as a focused task over the page. The
 * title and footer stay put while a tall body scrolls, so the actions are always in reach. On a
 * phone it rises from the bottom as a rounded card inset by the 16px gutter (grab handle, clear of
 * the safe area); from 768px it is a 12px-radius dialog, or a right-hand sheet for filters. Radix gives it the dialog role, a
 * focus trap, Escape to close and focus back on the control that opened it.
 */
export declare function Dialog({ open, onOpenChange, title, description, children, footer, footerLayout, placement, wide, size, bleed, initialFocusRef, returnFocusFallback, }: DialogProps): import("react/jsx-runtime").JSX.Element;
/** Closes the surrounding dialog; for a footer's Cancel. */
export declare const DialogClose: React.ForwardRefExoticComponent<DialogPrimitive.DialogCloseProps & React.RefAttributes<HTMLButtonElement>>;
```

## Preview

Live: the preview mounts `window.LAX.Dialog` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
