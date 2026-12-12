# PlainLink

An unstyled anchor with the kit's link props: the default `Link` the primitives draw when an app passes none.

## When to use

- The kit never imports a router. Components that navigate (TabNav, TextLink, MetricCell, FilterChipLink) take a `Link` prop; apps pass `next/link`, tests and previews pass PlainLink.
- It has no look of its own; style comes from the component that uses it.

## States

- None of its own. `aria-current` passes through.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A plain `<a href>`; `prefetch` is accepted and ignored.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`PlainLink`, `LinkComponent`, `LinkProps`

Source: `packages/ui/src/lax/link.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * The primitives never import a router. Apps pass their own link (e.g. `next/link`) so navigation stays
 * client-side, and tests pass a plain anchor.
 */
export type LinkProps = {
    href: string;
    className?: string;
    children?: React.ReactNode;
    "aria-current"?: "page" | "true";
    "aria-label"?: string;
    onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
    prefetch?: boolean;
};
export type LinkComponent = React.ComponentType<LinkProps>;
export declare function PlainLink({ prefetch: _prefetch, children, ...props }: LinkProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.PlainLink` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
