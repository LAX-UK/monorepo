# Menu

The kit's dropdown menu: non-modal, on lax-raised with lax-radius-menu and lax-shadow-md.

## When to use

- Row actions, "More" menus, choose-one settings (radio items) and toggles (checkbox items).
- `tone="danger"` for a destructive item; `shortcut` right-aligns its keys; `disabledReason` puts the reason under the label; MenuNote explains a group of disabled items.

## States

- Highlighted item (lax-hover), checked, radio chosen (dot), disabled with reason, danger. Rows 32px staff, 36px client.
- Known issue in the source: at client density, MenuCheckboxItem and MenuRadioItem lose their left inset (the density's `px-3` overrides the item's `pl-8`), so the check or dot overlaps the label. Visible in this preview's Client view; staff density is correct.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Non-modal, so the page stays available to assistive technology; focus moves in, arrows move through, Escape or a click outside closes and returns focus.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Menu`, `MenuTrigger`, `MenuContent`, `MenuItem`, `MenuCheckboxItem`, `MenuRadioGroup`, `MenuRadioItem`, `MenuLabel`, `MenuNote`, `MenuSeparator`

Source: `packages/ui/src/lax/menu.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * A menu that leaves the page as it is: non-modal, so opening it never hides the rest of the page
 * from assistive technology (a hidden page with a focusable skip link fails WCAG), while focus
 * still moves into the menu, arrows move through it, and Escape or a click outside closes it and
 * returns focus to the button.
 */
export declare function Menu({ modal, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenu>): import("react/jsx-runtime").JSX.Element;
export declare const MenuTrigger: React.ForwardRefExoticComponent<import("@radix-ui/react-dropdown-menu").DropdownMenuTriggerProps & React.RefAttributes<HTMLButtonElement>>;
export declare function MenuContent({ className, align, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuContent>): import("react/jsx-runtime").JSX.Element;
export declare function MenuItem({ className, tone, shortcut, disabledReason, disabled, children, asChild, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuItem> & {
    tone?: "default" | "danger";
    /** The item's keyboard shortcut, right-aligned: "e", "mod+c". */
    shortcut?: string;
    /** Disables the item and says why, on a line under its label. */
    disabledReason?: string;
}): import("react/jsx-runtime").JSX.Element;
export declare function MenuCheckboxItem({ className, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuCheckboxItem>): import("react/jsx-runtime").JSX.Element;
export declare const MenuRadioGroup: React.ForwardRefExoticComponent<import("@radix-ui/react-dropdown-menu").DropdownMenuRadioGroupProps & React.RefAttributes<HTMLDivElement>>;
/** One choice of several in a menu (density, page size); the chosen one shows a dot. */
export declare function MenuRadioItem({ className, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuRadioItem>): import("react/jsx-runtime").JSX.Element;
export declare function MenuLabel({ className, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuLabel>): import("react/jsx-runtime").JSX.Element;
/**
 * A line of muted text inside a menu that gives the reason a group of disabled items is
 * disabled. Items point to it with `aria-describedby`, so a screen reader hears the reason on
 * each one. It is not focusable and is not a menu item.
 */
export declare function MenuNote({ className, ...props }: React.ComponentPropsWithoutRef<"div">): import("react/jsx-runtime").JSX.Element;
export declare function MenuSeparator({ className, ...props }: React.ComponentPropsWithoutRef<typeof DropdownMenuSeparator>): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Menu` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
