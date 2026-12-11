# ConfirmDialog

The confirmation for destructive or high-impact actions: Cancel, then the one confirm, which shows its progress.

## When to use

- Before deleting, withdrawing, refunding. `tone` danger (red confirm), warning or info (ink confirm).
- A plain-text `body` is the description; richer content scrolls inside.

## States

- Open, loading (confirm shows `loadingLabel`, "Working…" by default, and ignores repeat presses).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- As Dialog.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ConfirmDialog`

Source: `packages/ui/src/lax/confirm-dialog.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ConfirmDialogTone = "danger" | "warning" | "info";
export type ConfirmDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    body: ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: ConfirmDialogTone;
    loading?: boolean;
    /** Replaces the confirm label while loading ("Removing…"); "Working…" when not given. */
    loadingLabel?: string;
    onConfirm: () => void | Promise<void>;
};
/**
 * The workspace's confirmation for destructive or high-impact actions, on the kit dialog: Cancel,
 * then the one confirm, which shows its progress and ignores repeat presses. A plain-text `body` is the
 * dialog's description; richer content goes in the scrolling body so a long one (the withdrawal
 * terms) never pushes the buttons out of reach on a phone sheet.
 */
export declare function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel, cancelLabel, tone, loading, loadingLabel, onConfirm, }: ConfirmDialogProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ConfirmDialog` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
