# SelectMenu

Choose one of a few values from a button that names the current one, as a menu of radio items.

## When to use

- List filters ("All roles") and a role picker in a row.
- The trigger keeps the field's height and edge, so it lines up with search fields beside it. Sizes sm 32px and md 36px.

## States

- Closed, open (pressed trigger, raised menu with lax-shadow-md), chosen item (dot), disabled.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `label` names the choice before the current value ("Role for Maya Okafor"); the menu works from the keyboard like every kit Menu.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`SelectMenu`

Source: `packages/ui/src/lax/select-menu.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type SelectMenuOption<T extends string> = {
    value: T;
    label: string;
};
export type SelectMenuProps<T extends string> = {
    value: T;
    onValueChange: (value: T) => void;
    options: readonly SelectMenuOption<T>[];
    /** What is being chosen, said before the current choice: "Role for Maya Okafor". */
    label: string;
    disabled?: boolean;
    /** The trigger's width: a list filter or a column of role pickers lines up at one width. */
    className?: string;
    size?: "sm" | "md";
};
/**
 * Choose one of a few values from a button that names the current one: a list filter ("All
 * roles"), a role in a row. A menu of radio items, so it reads as a choice to assistive
 * technology and works from the keyboard like every other menu; the button keeps the field's
 * height and edge so it lines up with search fields and inputs beside it.
 */
export declare function SelectMenu<T extends string>({ value, onValueChange, options, label, disabled, className, size, }: SelectMenuProps<T>): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.SelectMenu` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
