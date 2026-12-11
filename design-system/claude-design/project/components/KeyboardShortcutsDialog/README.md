# KeyboardShortcutsDialog

The `?` list: the shortcuts that work right now, in groups side by side from 768px.

## When to use

- Staff tools and the client workspace, opened with `?`.

## States

- Open (as Dialog); a bottom sheet on a phone.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Each line is the action, then its keys, read as "⌘K or /".
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`KeyboardShortcutsDialog`

Source: `packages/ui/src/lax/shortcuts-dialog.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/** One line of the list: what it does, and the keys that do it. */
export type ShortcutItem = {
    id: string;
    label: string;
    /**
     * The keys in kit syntax ("mod+k", "g h", "?"); several entries are alternatives, read as
     * "⌘K or /". A sequence's steps show as key caps side by side.
     */
    keys: readonly string[];
};
export type ShortcutGroup = {
    id: string;
    label: string;
    items: readonly ShortcutItem[];
};
export type KeyboardShortcutsDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    groups: readonly ShortcutGroup[];
    /** One line under the list, such as where else the same keys work. */
    note?: React.ReactNode;
};
/**
 * The `?` list: the shortcuts that work right now, in groups side by side from 768px (one column
 * on a phone, where it rises as a bottom sheet). Each line is the action, then its keys.
 */
export declare function KeyboardShortcutsDialog({ open, onOpenChange, groups, note, }: KeyboardShortcutsDialogProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.KeyboardShortcutsDialog` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
