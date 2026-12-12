# MarketingEditorialCard

The exhibition, story and placement card, square-cornered, whose title link stretches over the whole card so media and text share one tab stop.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- Stories, exhibitions, events and placements.
- Aspects: `landscape` 4:3 for features and rails; `portrait` 8:11 for story grids; `wide` 21:10 for a full-width lead; `cover` 3:2 for a story's cover.
- Layouts: `stacked` (text under the media); `split` (side by side from 768px, media 7 to text 5) for a card alone in its row; `row` (half and half at every width) for two cards stacked in one column of a mixed rail.

## Parts and behaviour

- Without `media` the card is text-led: a hairline above the text instead of an image or placeholder.
- The kicker is uppercase parts divided by a rule, e.g. Exhibition | London.
- `actions` sit under the details, above the stretched link, so each stays its own tab stop; `trailing` sits beside the title (e.g. a heart).

## Do and don't

- Do route CMS links through the product's safe-link component with `linkAs`.
- Don't add a placeholder picture when there is none: the hairline is the design.

## States in the preview

- Landscape, portrait and text-led
- Split layout
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-editorial-card.tsx`

## Props (from the types)

```ts
export type MarketingEditorialCardProps = {
  /** Heading level of the title: `h2` on a page whose cards follow the page title directly. */
  titleAs?: "h2" | "h3";
  /**
   * Fills the media slot (`absolute inset-0 size-full`). Without it the card is text-led: a
   * hairline above the text instead of an image or placeholder, at any layout.
   */
  media?: ReactNode;
  /**
   * `landscape` 4:3 for features and rails; `portrait` 8:11 for story grids (Figma `251:1312`);
   * `wide` 21:10 for a full-width lead (Figma `285:3008`, drawn about 1200×568); `cover` 3:2
   * for a story, whose cover image is always shown at that ratio.
   */
  aspect?: "landscape" | "portrait" | "wide" | "cover";
  layout?: keyof typeof LAYOUT_CLASS;
  /** Uppercase parts divided by a rule, e.g. ["Exhibition", "London"] or ["Article", "16 Apr 2026"]. */
  kicker?: readonly string[];
  title: string;
  /** Secondary lines under the title (date range, time and place, standfirst). */
  details?: readonly ReactNode[];
  /**
   * Buttons under the details, above the card's stretched link so each stays its own tab stop.
   * The card's own link still covers the rest of the card.
   */
  actions?: ReactNode;
  /** Beside the title, outside the link, so a nested control (heart) stays its own tab stop. */
  trailing?: ReactNode;
  /** Missing href renders the title as plain text. */
  href?: string | null;
  /** Products route CMS links through their own safe-link component; defaults to `next/link`. */
  linkAs?: ComponentType<EditorialCardLinkProps>;
  "data-testid"?: string;
};
```
