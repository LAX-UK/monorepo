# Button

The one button of the LAX kit, in six variants: primary, secondary, ghost, danger, danger-secondary and link.

## When to use

- Primary: the one main action of a view (a flat lax-ink fill with the lax-on-ink label). One per view.
- Secondary: every other action. An outline at lax-control-edge (3:1), no fill, no shadow, semibold label.
- Ghost: toolbars, rows and icon buttons where an outline would be noise.
- Danger: only the final destructive confirm (lax-danger-solid fill, white label), usually inside ConfirmDialog.
- Danger-secondary: a destructive action that opens that confirm (lax-danger outline and label).
- Link: a text action, underlined, with no box; 44px to touch on a coarse pointer.
- For navigation use ButtonLink (a real link that looks like a button), never a button with an onClick that changes the address.

## States

- Default, hover (fill step or lax-hover overlay), focus-visible (2px lax-focus ring offset 2px), pressed (lax-ink-pressed / lax-pressed and a 0.98 press scale on client pages; staff pages change colour only).
- Disabled: lax-line fill and lax-disabled-fg label, never an opacity fade. With `disabledReason` the button stays focusable (`aria-disabled`) and shows the reason in a tooltip.
- Loading: a spinner replaces the leading icon, the width is kept, repeat presses are ignored, `aria-busy` is set.
- Open: a menu trigger keeps the pressed look while its menu is open (`data-state=open`).
- Sizes: sm 32px, md 36px, lg 44px; icon-xs 24, icon-sm 32, icon-md 36, icon-lg 44. Icons are 16px at every size. In client density every size grows to 44px on a phone.
- Density: the label is 13px at staff density and 14px at client density, 500 weight (secondary and danger-secondary 600).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A native `<button type="button">` unless `type` is given.
- Icon-only sizes need an `aria-label` (and usually a Tooltip).
- `lax-target` grows every button to 44×44px on a coarse pointer.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Button`, `buttonVariants`

Source: `packages/ui/src/lax/button.tsx`, `packages/ui/src/lax/button-variants.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * The LAX system button, for the staff tools and the client workspace. Its look is
 * `buttonVariants` (a plain module, so server components can use the classes too).
 */
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & {
    /** Render the child (e.g. a router link) with button styling. */
    asChild?: boolean;
    /** Shows a spinner in place of the leading icon and blocks repeat clicks; width is kept. */
    loading?: boolean;
    /** Leading icon element, e.g. `<Plus />`. */
    icon?: React.ReactNode;
    /**
     * Disables the button and says why ("Refunds open once payment settles"). The button stays
     * focusable (`aria-disabled`, not `disabled`) and shows the reason in a tooltip on hover and
     * focus, so keyboard and screen reader users can find out what blocks it.
     */
    disabledReason?: string;
};
export declare const Button: React.ForwardRefExoticComponent<React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<(props?: ({
    variant?: "link" | "primary" | "secondary" | "ghost" | "danger" | "danger-secondary" | null | undefined;
    size?: "lg" | "sm" | "md" | "icon-xs" | "icon-sm" | "icon-md" | "icon-lg" | null | undefined;
} & import("class-variance-authority/types").ClassProp) | undefined) => string> & {
    /** Render the child (e.g. a router link) with button styling. */
    asChild?: boolean;
    /** Shows a spinner in place of the leading icon and blocks repeat clicks; width is kept. */
    loading?: boolean;
    /** Leading icon element, e.g. `<Plus />`. */
    icon?: React.ReactNode;
    /**
     * Disables the button and says why ("Refunds open once payment settles"). The button stays
     * focusable (`aria-disabled`, not `disabled`) and shows the reason in a tooltip on hover and
     * focus, so keyboard and screen reader users can find out what blocks it.
     */
    disabledReason?: string;
} & React.RefAttributes<HTMLButtonElement>>;

/**
 * The look of the LAX system button, for the staff tools and the client workspace. Six variants:
 * primary (one per view, a flat ink fill), secondary (an edge at 3:1, no fill, no shadow), ghost
 * (toolbars, rows), danger (the final destructive confirm, red fill), danger-secondary (a
 * destructive action that opens that confirm) and link (a text action, underlined). Sizes: sm 32,
 * md 36 and lg 44; the label follows the density (13px staff, 14px client), and in the client
 * workspace every size grows to 44px on a phone. Icons are 16px in every size so they centre on
 * the same optical line as the label.
 */
export declare const buttonVariants: (props?: ({
    variant?: "link" | "primary" | "secondary" | "ghost" | "danger" | "danger-secondary" | null | undefined;
    size?: "lg" | "sm" | "md" | "icon-xs" | "icon-sm" | "icon-md" | "icon-lg" | null | undefined;
} & import("class-variance-authority/types").ClassProp) | undefined) => string;
```

## Preview

Live: the preview mounts `window.LAX.Button` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
