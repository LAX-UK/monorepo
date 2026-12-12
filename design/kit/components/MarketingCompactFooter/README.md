# MarketingCompactFooter

The footer for pages with no room for the full one (a workspace, a task or sign-in): the copyright line, then the legal and help links.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- Workspace, task and sign-in pages. It draws as lax account's sign-in footer and the hosted sign-in footer do, so every compact footer in the family is the same.

## Parts and behaviour

- Links come in the order Privacy, Terms, Cookie settings, Help, where the product has them.
- Links are always underlined and sit in a 44px row.

## Do and don't

- Do pass the product's `Link` or a cookie settings button through `renderLink`.
- Don't use it on a marketing page: those take the full footer.

## States in the preview

- Compact footer
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

Framing: The footer has no side padding of its own: it sits inside the page's own column, which gives the gutter. The preview adds a 16px gutter for that reason.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-compact-footer.tsx`

## Props (from the types)

```ts
export type MarketingCompactFooterProps = {
  /** Who runs the product, e.g. `productCopyrightLine("bid")`. */
  copyright: ReactNode;
  /** Privacy, Terms, Cookie settings, Help: in that order where the product has them. */
  links: ReadonlyArray<MarketingFooterLink>;
  /** Defaults to a plain anchor; products pass their `Link` or a cookie settings button. */
  renderLink?: (link: MarketingFooterLink, className: string) => ReactNode;
```
