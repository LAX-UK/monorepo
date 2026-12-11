# Switch

The LAX switch: lax-ink when on, the 3:1 control edge when off, a near-white thumb and the one focus ring.

## When to use

- A setting that takes effect at once. In settings lists use ToggleRow.
- 32×20 at staff density, 40×24 at client density.

## States

- Off, on, hover, focus-visible, disabled (off and on), locked (`lockedReason`: held on, a lock in the thumb, the reason as description and tooltip).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Role switch. A locked switch stays focusable and reads its reason.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Switch`

Source: `packages/ui/src/lax/switch.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
type SwitchRootProps = React.ComponentPropsWithoutRef<typeof SwitchRoot>;
export type SwitchProps = SwitchRootProps & {
    /**
     * Held on by a rule the person cannot change here ("Required while you're bidding"). The
     * switch stays focusable and reads the reason as its description and in a tooltip; it shows a
     * lock in its thumb on a filled (on) track, so it never reads as off or as a broken control.
     */
    lockedReason?: string;
};
/**
 * The LAX switch: ink when on, the 3:1 control edge when off, a near-white thumb, and the one
 * focus ring. 32×20 for staff; 40×24 for clients, where it is a touch target in settings. The
 * colours and thumb are the same at both sizes.
 */
export declare function Switch({ className, lockedReason, ...props }: SwitchProps): import("react/jsx-runtime").JSX.Element;
export {};
```

## Preview

Live: the preview mounts `window.LAX.Switch` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
