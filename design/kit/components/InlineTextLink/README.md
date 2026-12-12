# InlineTextLink

A link inside a sentence: the kit underline, hover weight and focus ring, with the sentence's own size, weight and colour.

## When to use

- Links in running text and legal copy, and product names linked on first mention.
- Wraps across lines as plain text; TextLink would not.

## States

- Default (1px underline at 4px), hover (2px), focus-visible (ring), `aria-disabled`.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Underlined at rest, so it never relies on colour alone.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`InlineTextLink`, `textLinkInlineClass`

Source: `packages/ui/src/lax/inline-text-link.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type InlineTextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string;
    /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
    Link?: LinkComponent | React.ElementType;
};
/**
 * A link set inside a sentence (`textLinkInlineClass`): the kit's underline, hover line and focus
 * ring, with the sentence's own size, weight and colour, wrapping as plain inline text. For a
 * stand-alone link or "View all", use `TextLink`. Safe to render from a server component.
 */
export declare function InlineTextLink({ href, Link, className, children, ...anchor }: InlineTextLinkProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.InlineTextLink` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
