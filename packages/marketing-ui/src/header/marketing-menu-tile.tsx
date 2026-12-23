import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import { CARD_LINK_CARD, CardLink } from "../card-link.js";
import { MarketingCardMedia } from "../marketing-card-media.js";

export type MarketingMenuTileProps = {
  href: string;
  /** The item's name: the card's one link, clamped to two lines (the full text stays in the DOM). */
  title: string;
  /** The picture slot's contents, usually a `MenuTilePicture`. */
  picture: ReactNode;
  /** Draw the picture on the work mat (a work shown whole) instead of the plain frame. */
  onMat?: boolean;
  /**
   * An optional neutral status mark, such as a Live badge, on the text line above the quiet lines.
   * It sits under the picture, never over it.
   */
  status?: ReactNode;
  /** Up to two quiet lines under the title, one line each. Empty and null lines are left out. */
  lines?: readonly (ReactNode | null | undefined)[];
  /** Extra attributes for the card's one link; the menu's `data-megamenu-link` goes here. */
  linkAttributes?: Record<string, string>;
};

/**
 * The card for a menu tile that is not a person: a sale, a show, a category or a promo. It has
 * the artist menu card's 152px width, 4:5 frame, type, hover and focus, so every row reads as one
 * family. The link carries the title only; the status and lines follow it as plain text in the
 * same list item, so a screen reader reads them in order.
 */
export function MarketingMenuTile({
  href,
  title,
  picture,
  onMat = false,
  status,
  lines = [],
  linkAttributes,
}: MarketingMenuTileProps) {
  const quietLines = lines.filter((line) => line !== null && line !== undefined && line !== "");
  return (
    <article
      className={cn(
        "lax-card group flex h-full w-[152px] min-w-0 shrink-0 flex-col",
        CARD_LINK_CARD,
      )}
      data-testid="marketing-menu-tile"
    >
      <MarketingCardMedia
        className={cn("aspect-[4/5]", onMat ? "marketing-work-mat" : "bg-surface-container-low")}
      >
        <div aria-hidden className={cn("absolute inset-0 block", onMat && "p-[7%]")}>
          {picture}
        </div>
      </MarketingCardMedia>
      <div className="flex min-w-0 flex-1 flex-col pt-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="line-clamp-2 font-label text-sm font-medium leading-5 text-on-surface">
            <CardLink href={href} {...linkAttributes}>
              {title}
            </CardLink>
          </div>
          {status ? <div className="min-w-0">{status}</div> : null}
          {quietLines.slice(0, 2).map((line, position) => (
            <p
              key={position === 0 ? "line-1" : "line-2"}
              className="line-clamp-1 font-body text-xs leading-4 text-on-surface-variant"
            >
              {line}
            </p>
          ))}
        </div>
      </div>
    </article>
  );
}
