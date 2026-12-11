# Toaster

Feedback after an action, bottom right on desktop and above the thumb on a phone: a raised card with a hairline, 8px radius and lax-shadow-md.

## When to use

- Confirm that something happened ("Saved", "Lot archived" with Undo). A failure the person must act on belongs on the page as a Notice, not in a toast.
- Render one Toaster per app with the shell's `density`; raise toasts with sonner's `toast()` (the bundle exposes it as `LAX.toast` for previews).

## States

- Plain, success and error (an icon, never a colour fill), with one ink action (Undo), loading; pauses on hover.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A polite live region; the Undo action is a real button.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Toaster`, `TOAST_DURATION_MS`, `UNDO_TOAST_DURATION_MS`

Source: `packages/ui/src/lax/toaster.tsx`, `packages/ui/src/lax/toast-durations.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * Feedback after an action, bottom right on desktop, above the thumb on a phone. A raised surface
 * with a hairline, 8px radius and shadow md; a sentence-case title, one optional line and at most
 * one ink action (Undo). Success and failure carry an icon, never a colour fill, and a failure the
 * person must act on belongs on the page, not in a toast.
 *
 * The toaster renders at the end of `<body>`, outside the shell, so it takes the density as a
 * prop. `mobileOffset` lifts it above a phone's bottom tab bar; `offset` (24px on every side by
 * default) lets a host lift it on desktop too, above something docked at the bottom edge.
 */
export declare function Toaster({ density, offset, mobileOffset, }: {
    density?: LaxDensity;
    offset?: ComponentProps<typeof BaseToaster>["offset"];
    mobileOffset?: ComponentProps<typeof BaseToaster>["mobileOffset"];
}): import("react/jsx-runtime").JSX.Element;

/** A plain confirmation stays 5s; one with Undo stays 10s, and both pause while hovered. */
export declare const TOAST_DURATION_MS = 5000;
export declare const UNDO_TOAST_DURATION_MS = 10000;
```

## Preview

Live: the preview mounts `window.LAX.Toaster` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
