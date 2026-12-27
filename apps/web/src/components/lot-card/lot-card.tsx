import { LotCardLotLine } from "@/components/lot-card/lot-card-lot-line";
import type { DepartmentDisplayStyle } from "@auction/domain";
import { CARD_LINK_CARD, CardLink } from "@auction/marketing-ui/card-link";
import { lotCardMediaClasses } from "@auction/marketing-ui/lot-media/lot-card-media-frame";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import type { ComponentPropsWithoutRef, ComponentType, ReactNode } from "react";

/**
 * What the card hands the component that draws its one link (the title, stretched over the card):
 * a `next/link`'s props, plus the lot for a link that names a view transition (search).
 */
export type LotCardLinkProps = ComponentPropsWithoutRef<typeof Link> & {
  /** The lot, for a link that names a view transition (search). */
  lotId?: string | undefined;
};

function PlainLink({ lotId: _lotId, ...props }: LotCardLinkProps) {
  return <Link {...props} />;
}

function PlainMediaBox({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={className}>{children}</span>;
}

export type LotCardProps = {
  href: string;
  title: string;
  /** h3 inside a titled section (default), h2 on a listing page. */
  titleAs?: "h2" | "h3";
  /** "Lot 12": the line under the picture that carries the save heart. */
  lotLabel: string | null;
  /** How the lot's department shows its picture (one frame for every style: decision 4). */
  mediaStyle: DepartmentDisplayStyle;
  /** The picture: an image that fills its box. It is shown whole, centred on the mat. */
  media: ReactNode;
  /**
   * The box the picture fills, when a surface needs its own (the sale page and search sample the
   * picture's tones for the status pill: `AdaptiveMediaFrameContainer`). A plain box by default.
   */
  MediaBox?: ComponentType<{ className?: string; children: ReactNode }>;
  /** Draws the title link, which is the card's one link; `next/link` by default. */
  LinkComponent?: ComponentType<LotCardLinkProps>;
  /** The lot, for the view transition attributes and a transition link. */
  lotId?: string;
  /** "Yours", over the top-left of the picture. Not interactive. */
  badge?: ReactNode;
  /**
   * The sale status pill (Sold, Unsold, In saleroom, Up next): with the badge, the only thing
   * that sits on the picture (decision 1). It places itself in the bottom-left corner
   * (`LOT_CARD_STATUS_CORNER`).
   */
  status?: ReactNode;
  /** Extra classes for the picture's frame, e.g. the "on the block" ring. */
  pictureClassName?: string;
  /** The save heart, at the right end of the "Lot N" line (decision 2). */
  save?: ReactNode;
  /** The quick look label (decision 3): shown over the picture on desktop hover and focus. */
  quickLook?: ReactNode;
  /** A line between the "Lot N" line and the title, e.g. "On the block". */
  flag?: ReactNode;
  /** Under the title: the artist, or year and medium. */
  subtitle?: ReactNode;
  /** Under the subtitle: the sale the lot is in, for a list of lots from several sales. */
  saleLine?: ReactNode;
  /** Estimate, price and clock, the bidder's standing: pinned to the bottom of the card. */
  meta?: ReactNode;
  /** The full-width button: what the viewer can do next (decision 6). None when there is none. */
  action?: ReactNode;
  className?: string;
  /** Extra attributes on the card, e.g. the view transition root. */
  rootAttributes?: Readonly<Record<string, string | boolean>>;
  /** Extra attributes on the picture box, e.g. the view transition image. */
  mediaAttributes?: Readonly<Record<string, string | boolean>>;
};

/** Where the sale status pill sits on the picture: the same corner on every lot card. */
export const LOT_CARD_STATUS_CORNER =
  "pointer-events-none absolute bottom-3 left-3 z-[1] inline-flex max-w-[calc(100%-1.5rem)]";

/**
 * The lot card: the only one on Bid. The sale page, search (grid and card views), the home rails,
 * the artist page and the department grids all draw their lots with it, each supplying only the
 * data and the parts it has, so a lot looks and behaves the same wherever it appears.
 *
 * - The picture: shown whole on one mat (decision 4), with nothing on it at rest but the status
 *   pill and the owner badge (decision 1). A click anywhere on the card opens the lot: the title is
 *   the card's one link, stretched over the card (`CardLink`), so each card is read once and there
 *   is no second picture link. The heart, quick look and the bidder's buttons sit above that layer.
 * - The "Lot N" line, with the save heart at its right end (decision 2).
 * - The title, then the quick look label: after the title in reading and tab order, drawn over
 *   the bottom of the picture by the card's grid (styles/lot-card.css), and only for a hovering
 *   fine pointer (decision 3).
 * - Meta (estimate, price line, bidder state) and the action slot, pinned to the bottom so prices
 *   and buttons line up across a row.
 *
 * No hooks: it renders on the server (home, artist, search) and inside the sale page's client grid.
 */
export function LotCard({
  href,
  title,
  titleAs: Title = "h3",
  lotLabel,
  mediaStyle,
  media,
  MediaBox = PlainMediaBox,
  LinkComponent = PlainLink,
  lotId,
  badge,
  status,
  pictureClassName,
  save,
  quickLook,
  flag,
  subtitle,
  saleLine,
  meta,
  action,
  className,
  rootAttributes,
  mediaAttributes,
}: LotCardProps) {
  const frame = lotCardMediaClasses(mediaStyle);
  return (
    <article
      data-testid="lot-card"
      className={cn(
        "lax-card lax-card-lift group lot-card h-full w-full min-w-0",
        CARD_LINK_CARD,
        className,
      )}
      {...rootAttributes}
    >
      <div
        data-testid="lot-card-media"
        className={cn(
          "lot-card-picture lax-card-media relative w-full overflow-hidden rounded-lg",
          frame.frame,
          pictureClassName,
        )}
        data-media-style={mediaStyle}
        {...mediaAttributes}
      >
        <MediaBox className="absolute inset-0 block">
          {/* The card's link names it; the picture's alt would read the title a second time. */}
          <span aria-hidden className={cn("block size-full", frame.inset)}>
            <span className={cn("relative block size-full", frame.image)}>{media}</span>
          </span>
        </MediaBox>
        {badge ? (
          <div className="pointer-events-none absolute left-3 top-3 z-[1]">{badge}</div>
        ) : null}
        {status}
      </div>

      <div className="lot-card-head flex min-w-0 flex-col gap-3">
        <LotCardLotLine label={lotLabel} save={save} />
        {flag}
        <div className="min-w-0">
          <Title className="m-0 line-clamp-2 font-body text-sm font-semibold leading-snug text-lax-fg md:text-lg md:leading-6 dark:text-on-surface">
            <CardLink<{ lotId?: string | undefined }>
              Link={LinkComponent}
              href={href}
              lotId={lotId}
              className="hover:underline"
            >
              {title}
            </CardLink>
          </Title>
          {subtitle ? (
            <div className="mt-1 line-clamp-1 font-body text-sm leading-5 text-lax-fg dark:text-on-surface-variant">
              {subtitle}
            </div>
          ) : null}
          {saleLine}
        </div>
      </div>

      {quickLook}

      <div className="lot-card-foot flex min-w-0 flex-col gap-1.5">
        {meta}
        {action ? (
          // `empty:hidden`: an action drawn only for some viewers (`LotCardViewerGate`) leaves no gap.
          <div className="mt-1 w-full min-w-0 empty:hidden" data-testid="lot-card-action">
            {action}
          </div>
        ) : null}
      </div>
    </article>
  );
}
