# MarketingFeatureCard

The cream, square-cornered feature card for collector guides and promotions: copy with a trailing link, beside or under a picture, or copy only.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- `split`: copy beside the media from 768px up, stacked below it on a phone.
- `vertical`: media above copy. `text`: copy only.

## Parts and behaviour

- A missing `href` renders the title as plain text and hides the link affordance.

## Do and don't

- Do keep the link label short and specific (`ctaLabel`).
- Don't use it for items for sale: that is the work card.

## States in the preview

- Split, vertical and text
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-feature-card.tsx`

## Props (from the types)

```ts
export type MarketingFeatureCardProps = {
  /**
   * `split`: copy beside media from `md` up (stacked below it). `vertical`: media above copy.
   * `text`: copy only.
   */
  variant?: "split" | "vertical" | "text";
  title: string;
  body?: string | null;
  /** Label of the trailing link affordance. */
  ctaLabel?: string;
  /** Fills the media slot (`absolute inset-0 size-full`); ignored by the `text` variant. */
  media?: ReactNode;
  /** Missing href renders the title as plain text and hides the affordance. */
  href?: string | null;
  /** Products route CMS links through their own safe-link component; defaults to `next/link`. */
  linkAs?: ComponentType<FeatureCardLinkProps>;
  headingLevel?: "h2" | "h3";
  "data-testid"?: string;
};
```
