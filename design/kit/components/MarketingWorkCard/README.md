# MarketingWorkCard

The item card shared by lots (lax bid), editions (lax shop) and originals (lax art): the picture whole on a mat, then title, subtitle, details and a price or result pinned to the bottom.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- Any grid or rail of items for sale or sold, in any department: art, watches, motor cars, jewellery and more.
- `MarketingWorkGrid`: two columns on phones, up to four on wide screens.

## Parts and behaviour

- The picture is shown whole with `object-contain`, never cropped; the mat shows around it. The mat's tone, edge and image shadow come from the product's `--color-work-mat`, `--color-work-mat-edge` and `--filter-work-mat-image`.
- lax bid lots pass `mediaStyle` (the department's display style: wall, object, product, showcase or document). Every style currently uses the same frame (4:5 box, 7% inset, contain, mat, soft shadow), so titles, estimates and status line up across a row of mixed lots.
- Slots: `mediaBadge` (top-left, e.g. "Yours"), `mediaStatus` (bottom-left, e.g. a lot status), `overlayAction` (top-right, interactive, e.g. a save heart), `action` beside the title, `footerNote` and `footer` pinned to the bottom.

## Do and don't

- Do mix departments freely: the one frame keeps a row even.
- Do pin the edition size or note with `footerNote`, so it lines up however long the titles are.
- Don't crop a picture to fill the box.

## States in the preview

- Mixed departments in one grid
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-work-card.tsx`
- `packages/marketing-ui/src/lot-media/lot-card-media-frame.ts`

## Props (from the types)

```ts
export type MarketingWorkCardProps = {
  href: string;
  title: string;
  /** h2 on a listing page, h3 inside a titled section. */
  titleAs?: "h2" | "h3";
  /**
   * Image filling the mat (absolutely positioned). It is shown whole with `object-contain`, so
   * a work is never cropped; the mat shows around it. The mat's tone, dark edge and image shadow
   * come from the product's `--color-work-mat`, `--color-work-mat-edge` and
   * `--filter-work-mat-image` (`.marketing-work-mat`).
   */
  media: ReactNode;
  /**
   * How a lot's department shows its picture (Bid lots): see `lotCardMediaFrame`. Left out, the
   * card keeps the product's own mat, as on Shop and lax.art.
   */
  mediaStyle?: DepartmentDisplayStyle;
  /** Badge over the top-left of the mat, e.g. "Yours". */
  mediaBadge?: ReactNode;
  /** Status over the bottom-left of the mat, e.g. a lot status. */
  mediaStatus?: ReactNode;
  /**
   * Control over the top-right of the mat, e.g. a save heart. Interactive, unlike the badge and
   * status. None by default, so cards that do not pass it are unchanged.
   */
  overlayAction?: ReactNode;
  /** Control beside the title, e.g. a save heart. */
  action?: ReactNode;
  /** Line under the title, e.g. the artist link. */
  subtitle?: ReactNode;
  /** Supporting lines: year and medium, size, estimate. */
  details?: ReactNode;
  /**
   * Quiet line pinned to the bottom above `footer`, e.g. the edition size. Pinned rather than
   * under the subtitle, so it lines up across a row however long the titles are.
   */
  footerNote?: ReactNode;
  /** Price or result, pinned to the bottom of the card. */
  footer?: ReactNode;
  className?: string;
  "data-testid"?: string;
};
```
