import type { DepartmentDisplayStyle } from "@auction/domain";
import { cn } from "@auction/ui";
import { Children, type ReactNode, isValidElement } from "react";
import { CARD_LINK_CARD, CardLink, CardLinkRaised } from "./card-link.js";
import { lotCardMediaClasses } from "./lot-media/lot-card-media-frame.js";
import { MarketingCardMedia } from "./marketing-card-media.js";
import { MarketingCardReveal } from "./motion/index.js";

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

/** Artwork card shared by lots (Bid), editions (Shop) and originals (lax.art). */
export function MarketingWorkCard({
  href,
  title,
  titleAs: Title = "h3",
  media,
  mediaStyle,
  mediaBadge,
  mediaStatus,
  overlayAction,
  action,
  subtitle,
  details,
  footerNote,
  footer,
  className,
  "data-testid": testId = "marketing-work-card",
}: MarketingWorkCardProps) {
  const styled = mediaStyle ? lotCardMediaClasses(mediaStyle) : null;
  return (
    <article
      className={cn(
        "lax-card lax-card-lift group flex h-full min-w-0 flex-col",
        CARD_LINK_CARD,
        className,
      )}
      data-testid={testId}
    >
      <MarketingCardMedia
        className={styled ? styled.frame : "marketing-work-mat aspect-[4/5]"}
        data-media-style={mediaStyle}
      >
        {/* The card's link names it; the picture's alt would read the title a second time. */}
        <div aria-hidden className={cn("absolute inset-0 block", styled ? styled.inset : "p-[7%]")}>
          <span
            className={cn(
              "relative block size-full",
              styled ? styled.image : "[&_img]:!object-contain",
            )}
          >
            {media}
          </span>
        </div>
        {mediaBadge ? (
          <div className="pointer-events-none absolute left-2 top-2 z-[1]">{mediaBadge}</div>
        ) : null}
        {overlayAction ? (
          <CardLinkRaised className="absolute right-2 top-2">{overlayAction}</CardLinkRaised>
        ) : null}
        {mediaStatus ? (
          <div className="pointer-events-none absolute bottom-2 left-2 z-[1] max-w-[calc(100%-1rem)]">
            {mediaStatus}
          </div>
        ) : null}
      </MarketingCardMedia>
      <div className="flex min-w-0 flex-1 flex-col pt-3 md:pt-4">
        <div className="flex items-start gap-2">
          <Title className="line-clamp-2 min-w-0 flex-1 font-headline text-base font-medium leading-6 text-on-surface">
            <CardLink href={href}>{title}</CardLink>
          </Title>
          {action ? (
            <CardLinkRaised className="-mr-2 -mt-2 shrink-0">{action}</CardLinkRaised>
          ) : null}
        </div>
        {subtitle ? (
          // A link in the subtitle (the artist) has its own job: raised above the card's layer. Only
          // the link is raised, so the rest of the line still opens the card.
          <div className="mt-0.5 min-w-0 font-body text-sm leading-6 text-on-surface-variant [&_a]:relative [&_a]:z-10 [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center">
            {subtitle}
          </div>
        ) : null}
        {details ? (
          <div className="mt-1 flex min-w-0 flex-col gap-0.5 font-body text-sm leading-5 text-on-surface-variant">
            {details}
          </div>
        ) : null}
        {footerNote || footer ? (
          <div className="mt-auto flex min-w-0 flex-col items-start gap-1 pt-3 font-body text-sm leading-5">
            {footerNote ? (
              <div className="min-w-0 text-on-surface-variant" data-slot="footer-note">
                {footerNote}
              </div>
            ) : null}
            {footer ? (
              <div
                className="w-full min-w-0 font-medium text-on-surface [&_:is(a,button)]:relative [&_:is(a,button)]:z-10"
                data-slot="footer"
              >
                {footer}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

export const MARKETING_WORK_GRID_CLASS =
  "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:gap-x-6 xl:grid-cols-4";

export type MarketingWorkGridProps = {
  children: ReactNode;
  "aria-label"?: string;
  className?: string;
  "data-testid"?: string;
};

/** Responsive works grid: two columns on phones, up to four on wide screens. */
export function MarketingWorkGrid({
  children,
  "aria-label": ariaLabel,
  className,
  "data-testid": testId,
}: MarketingWorkGridProps) {
  return (
    <ul
      className={cn(MARKETING_WORK_GRID_CLASS, className)}
      aria-label={ariaLabel}
      data-testid={testId}
    >
      {Children.toArray(children).map((child, index) => (
        <li
          key={isValidElement(child) && child.key != null ? child.key : index}
          className="min-w-0"
        >
          {/* Full height through the reveal wrapper, so each card's footer sits on the row's
              bottom edge and prices line up. */}
          <MarketingCardReveal index={index} className="h-full" innerClassName="h-full">
            {child}
          </MarketingCardReveal>
        </li>
      ))}
    </ul>
  );
}
