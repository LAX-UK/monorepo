# ToggleRow

A setting as a row: label and description on the left, the switch on the right, at least 64px tall.

## When to use

- Notification and privacy settings. The description says what turning it on does.

## States

- Off, on, saving (switch keeps its new position with a spinner), error (message replaces the description and is announced), disabled, locked (reason at full contrast).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The label names the switch and the description describes it, so the row reads as one control.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ToggleRow`

Source: `packages/ui/src/lax/toggle-row.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ToggleRowProps = {
    label: string;
    /** One line on what turning it on does: "Lot closing soon". */
    description?: React.ReactNode;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** Unavailable for now; the description says when it will be. */
    disabled?: boolean;
    /** Held on by a rule the person cannot change here; the reason is read and shown. */
    lockedReason?: string;
    /** The change is being saved: the switch keeps its new position and shows a spinner. */
    saving?: boolean;
    /** The change failed to save; the message replaces the description. */
    error?: string | null;
    className?: string;
};
/**
 * A setting as a row: label and description on the left, the switch on the right, at least 64px
 * tall. The label names the switch and the description describes it, so the whole row reads as
 * one control. A locked row adds its reason as a line of text at full contrast (and the switch
 * reads it as its description); a failed save says so under the label and announces it.
 */
export declare function ToggleRow({ label, description, checked, onCheckedChange, disabled, lockedReason, saving, error, className, }: ToggleRowProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ToggleRow` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
