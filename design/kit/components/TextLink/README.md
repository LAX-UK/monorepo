# TextLink

The LAX text link: lax-fg ink, underlined 1px at a 4px offset, 2px on hover, for stand-alone links and "View all".

## When to use

- A link on its own line, under a list ("View all" with `chevron`), or an inline action in a row.
- Set `external` for another site: it opens in a new tab with the external icon and a spoken "(opens in a new tab)".
- Inside a sentence use InlineTextLink, which takes the sentence's own size and wraps.
- Product accents (lax bid navy, lax shop aubergine) colour links only on those products' public pages; the kit link is always ink.

## States

- Default (underlined at rest, never colour alone), hover (2px underline), focus-visible (ring), `aria-disabled` (lax-disabled-fg, not clickable).
- Size follows the density: 13px staff, 14px client, 500 weight.
- Long text: the label wraps anywhere (`overflow-wrap: anywhere`) instead of overflowing a narrow cell, and the chevron or external icon stays beside it.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- A real anchor; `aria-disabled` removes pointer events but keeps the text readable at 3:1.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`TextLink`, `textLinkClass`

Source: `packages/ui/src/lax/text-link.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type TextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string;
    /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
    Link?: LinkComponent | React.ElementType;
    /** Adds the 16px chevron that marks a list's "View all". */
    chevron?: boolean;
    prefetch?: boolean;
    /** Opens in a new tab: adds the external icon and a spoken note, and sets `target` and `rel`. */
    external?: boolean;
};
/**
 * The LAX text link: ink and underlined (`textLinkClass`), for running text, "View all" and
 * inline actions. Safe to render from a server component. Anchor attributes pass through.
 */
export declare function TextLink({ href, Link, chevron, className, children, prefetch, external, ...anchor }: TextLinkProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.TextLink` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
