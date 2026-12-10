import { BidResponsiveImg } from "@/components/media/bid-responsive-img";
import type { SalePicture } from "@/lib/home-sections/sale-picture";
import { MARKETING_CARD_LIFT } from "@/lib/marketing/chrome";
import { bidCardSrcSet } from "@/lib/media/bid-image-src-set";
import { CARD_LINK_CARD, CardLink } from "@auction/marketing-ui/card-link";
import { MarketingCardMedia } from "@auction/marketing-ui/marketing-card-media";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { PLACEHOLDER_LABELS } from "@auction/ui/components/media-placeholder-labels";
import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

/** The frame is 76px wide on a phone, 96px from 768px and 120px from 1024px, always 4:5. */
const FRAME_SIZES = "(min-width: 1024px) 120px, (min-width: 768px) 96px, 76px";

/**
 * What a cover asks the server for. It fills the frame (`object-cover`), so it is drawn as wide as
 * the frame is tall times its own shape when that is wider than the frame; asking for the frame's
 * width alone would stretch a landscape cover past its file.
 */
export function coverSizes(aspect: number): string {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return `(min-width: 1024px) max(120px, calc(150px * ${a})), (min-width: 768px) max(96px, calc(120px * ${a})), max(76px, calc(95px * ${a}))`;
}

/** A focal point (0 to 1 on each axis) as the CSS position that keeps it in the frame. */
function focalPosition({ x, y }: { x: number; y: number }): string {
  return `${Math.round(x * 100)}% ${Math.round(y * 100)}%`;
}

/**
 * A sale's picture in its 4:5 frame. A cover fills the frame at its focal point; a lead lot is
 * shown whole on the mat, as a lot card shows a work; with neither, the hatched placeholder. A
 * picture that fails to load becomes the hatch too (the label shows on a 120px frame only).
 */
export function HomeSalePicture({ picture }: { picture: SalePicture }) {
  return (
    <MarketingCardMedia className="relative aspect-[4/5] rounded-lax-badge bg-surface-container">
      {picture.kind === "none" ? (
        <MediaPlaceholder fill decorative label={PLACEHOLDER_LABELS.saleCover} />
      ) : (
        <BidResponsiveImg
          src={picture.src}
          srcSet={bidCardSrcSet(picture.src)}
          sizes={picture.kind === "cover" ? coverSizes(picture.aspect) : FRAME_SIZES}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn(
            "absolute inset-0 size-full",
            picture.kind === "cover" ? "object-cover" : "object-contain p-2",
          )}
          style={
            picture.kind === "cover" ? { objectPosition: focalPosition(picture.focal) } : undefined
          }
        />
      )}
    </MarketingCardMedia>
  );
}

type Props = {
  href: string;
  title: string;
  picture: SalePicture;
  /** The line above the title: a date, or a state badge. */
  when?: ReactNode;
  /** The lines under the title: how the sale is held and its lot count, a close line. */
  meta?: ReactNode;
  /** Controls under the lines; each is its own control, raised above the row's link. */
  actions?: ReactNode;
};

/**
 * One sale as a compact row, the same wherever sales are listed: a 4:5 picture, a line above the
 * title, the title (the row's one link, stretched over the row), the lines under it and the
 * actions. Interactive controls in the slots must sit in `CardLinkRaised`, never inside the link.
 */
export function HomeSaleRow({ href, title, picture, when, meta, actions }: Props) {
  return (
    <article
      data-sale-row=""
      className={cn(
        "group/card grid h-full grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-3 overflow-hidden rounded-lax-card border border-lax-line bg-surface p-3 md:grid-cols-[6rem_minmax(0,1fr)] md:gap-4 lg:grid-cols-[7.5rem_minmax(0,1fr)]",
        CARD_LINK_CARD,
        MARKETING_CARD_LIFT,
      )}
    >
      <HomeSalePicture picture={picture} />
      <div className="flex min-w-0 flex-col gap-1">
        {when}
        <h3 className="m-0 line-clamp-2 font-headline text-base font-medium leading-6 text-on-surface md:text-lg md:leading-7">
          <CardLink href={href}>{title}</CardLink>
        </h3>
        {meta}
        {actions ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">{actions}</div>
        ) : null}
      </div>
    </article>
  );
}
