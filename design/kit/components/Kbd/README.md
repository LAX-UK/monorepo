# Kbd

Keyboard hints as key caps: Kbd for one glyph, ShortcutKeys for kit syntax ("mod+k", "g h").

## When to use

- Beside a menu item, in a tooltip, in a field's trailing slot, in the shortcuts dialog.
- `mod` shows ⌘ on a Mac and Ctrl elsewhere.

## States

- Static. Caps are 24px tall on lax-radius-badge; digits use text-2xs.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Decorative next to a label that says the action.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Kbd`, `ShortcutKeys`, `shortcutKeyCaps`

Source: `packages/ui/src/lax/kbd.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/** A keyboard hint, e.g. ⌘K. */
export declare function Kbd({ children, className }: {
    children: React.ReactNode;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * "g o" as two key caps, "mod+s" as ⌘ S (Ctrl S off a Mac), "?" as itself, through
 * `shortcutKeyCaps`. The server renders ⌘ and the browser corrects it after mount, so the first
 * paint matches.
 */
export declare function ShortcutKeys({ keys, className, sequence, }: {
    keys: string;
    className?: string;
    /** How the steps of a sequence read: "G then H", or just the key caps side by side. */
    sequence?: "then" | "caps";
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Kbd` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
