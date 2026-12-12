# MarketingArtistCard

The person card shared by lax bid, lax shop and lax art: a portrait (or a representative work, or initials), the name, a facts line and a caption.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- Directories and rails of artists or makers. `MarketingArtistGrid`: two columns on phones, three beside the filter rail, four on wide screens.
- `density="compact"` for rails.

## Parts and behaviour

- Without a portrait, a representative `work` is shown whole on the paper mat, as on the work cards.
- With neither: `withoutImage="placeholder"` keeps the hatched initials (lax art), `"initials"` shows the initials alone on the plain surface (lax shop), `"text"` is a card of text only.
- `action` sits beside the name (kept off the picture); `actionPlacement="inline"` keeps a small icon action at the end of the name line at every width.

## Do and don't

- Do use `nameAs` for the right heading level: h2 on the directory, h3 or h4 inside titled sections.
- Don't put a Follow control on the portrait: it goes beside the name.

## States in the preview

- Portrait, representative work, hatched initials and text only
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-artist-card.tsx`

## Props (from the types)

```ts
export type MarketingArtistCardProps = {
  href: string;
  name: string;
  /** h2 on the directory, h3 or h4 inside titled sections. */
  nameAs?: "h2" | "h3" | "h4";
  /** Portrait filling the frame (absolutely positioned, `object-cover`). Initials show without one. */
  portrait?: ReactNode;
  /** Plain facts line, e.g. "British · b. 1956". */
  facts?: string | null;
  /** What this product holds for the artist, e.g. "12 lots" or "3 editions". */
  caption?: ReactNode;
  /**
   * A representative work for an artist without a portrait: shown whole on the paper mat, as on
   * the work cards.
   */
  work?: ReactNode;
  /**
   * What an artist with neither portrait nor work gets. `placeholder` keeps the hatched initials
   * (lax.art); `initials` shows the initials alone on the plain surface, with no hatch (Shop);
   * `text` is a card of text only: name, facts and caption, no image area.
   */
  withoutImage?: "placeholder" | "initials" | "text";
  /** Badges over the top-left of the portrait, e.g. Featured. */
  badges?: ReactNode;
  /** Icon control over the bottom-right of the portrait, e.g. a watch heart. */
  overlayAction?: ReactNode;
  /** Control beside the name, e.g. a Follow button or a follow heart (kept off the picture). */
  action?: ReactNode;
  /**
   * `stack` (default): a wide action such as a Follow button drops under the name on phones.
   * `inline`: a small icon action stays at the right end of the name line at every width, as the
   * save heart does on the lot card's "Lot N" line.
   */
  actionPlacement?: "stack" | "inline";
  /** Smaller type and spacing for rails. */
  density?: "default" | "compact";
  className?: string;
};
```
