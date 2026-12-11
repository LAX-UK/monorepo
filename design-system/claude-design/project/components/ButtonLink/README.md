# ButtonLink

A link that looks like a button, for actions that go somewhere (a new page or another site).

## When to use

- Use when the action navigates: "Open sale", "Go to my account". Takes the Button variants and sizes.
- Pass the app's router link as `Link` (for example `next/link`); without it a plain anchor is drawn.
- Safe to render from a server component, unlike `Button asChild` with a server-built link.

## States

- As Button: default, hover, focus-visible, pressed. No loading or disabled state: a link that cannot be followed is not shown.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A real `<a href>`: it can be opened in a new tab and announced as a link.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ButtonLink`

Source: `packages/ui/src/lax/button-link.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ButtonLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & VariantProps<typeof buttonVariants> & {
    href: string;
    /**
     * The app's link component (e.g. `next/link`) for client-side navigation; a plain anchor when
     * left out (external addresses, sign-in hand-offs).
     */
    Link?: React.ElementType;
    /** Leading icon element, e.g. `<Plus />`. */
    icon?: React.ReactNode;
    prefetch?: boolean;
    /** Forwarded to the app's link component; only meaningful with `Link`. */
    scroll?: boolean;
    /** Forwarded to the app's link component: replace the current history entry instead of adding one. */
    replace?: boolean;
};
/**
 * A link that looks like a button, safe to render from a server component. `Button asChild` with
 * a `<Link>` child built on the server can reach the Slot as a deferred reference, and the Slot
 * then renders nothing; here the link element is made on the client, next to the Slot.
 */
export declare function ButtonLink({ href, Link, variant, size, icon, className, children, prefetch, ...anchor }: ButtonLinkProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ButtonLink` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
