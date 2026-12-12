# MarketingCardRow

A list of cards that recomposes for its count: a wide feature for one, a pair for two, the grid for three or more; it renders nothing when there are no items.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- Any rail or section of cards whose count varies, so one or two items never sit lost in a four-column grid.
- `max` caps the row: at most `max` items, as one row of three or whole rows of four, never a partial row. Link to the rest.

## Parts and behaviour

- `renderItem` receives the layout (`feature`, `pair` or `grid`), so the host can give a single item its wide form.

## Do and don't

- Do give the list an `aria-label`.
- Don't pad a row with placeholders to fill it.

## States in the preview

- One item: feature
- Two items: pair
- Four items: grid
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-card-row.tsx`
- `packages/marketing-ui/src/marketing-row-layout.ts`

## Props (from the types)

```ts
export type MarketingCardRowProps<T> = {
  items: readonly T[];
  getKey: (item: T) => string;
```
