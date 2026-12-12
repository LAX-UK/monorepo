# MarketingCardShell

The frame every public card is built in: a rounded `bg-surface` shell that lifts on hover with a focus-within ring, and `MarketingCardMedia`, the media box whose picture zooms when the frame is hovered.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- As the outer frame of a new card, so it moves and focuses like every other card.
- `interactive={false}` renders an `article` with no lift and no focus ring, for a card that is not a link.

## Parts and behaviour

- `asChild` puts the shell's classes on its child (for example a link) instead of a wrapper.
- `MarketingCardMedia` is `lax-card-media`: its images zoom when the `lax-card` frame around it is hovered (the kit's hover-press rules), on a mouse only.

## Do and don't

- Do stretch one link over the card so the whole card is one tab stop.
- Don't animate a card yourself: lift and zoom come from the kit's card classes and the motion tokens.

## States in the preview

- Interactive and static shells
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-card-shell.tsx`
- `packages/marketing-ui/src/marketing-card-media.tsx`

## Props (from the types)

```ts
type MarketingCardShellProps = {
  asChild?: boolean;
  interactive?: boolean;
  className?: string;
  children: ReactNode;
}

type MarketingCardMediaProps = {
  className?: string;
  "data-media-style"?: string | undefined;
  children: ReactNode;
};
```
