import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import { type ComponentType, Fragment, type ReactNode } from "react";
import { CardLinkRaised } from "../card-link.js";
import { lotCardMediaFrame, lotCardMediaGroundClass } from "./lot-card-media-frame.js";

/**
 * The lot preview strip (spec H6): a few of a sale's lots as small pictures under a card's meta
 * line. Presentational: the page chooses the lots and draws each picture (`alt=""`, lazy, with
 * the strip's `sizes`); the strip lays them out.
 *
 * Each picture sits whole on the mat in a 1:1 box (the one-frame look at thumbnail size), 6px
 * apart. The boxes have a fixed ratio, so the strip never shifts the page as pictures load.
 * Decorative: the card's own link names the sale, and the lot count is already in its meta line.
 */
export type LotPreviewStripItem = {
  id: string;
  picture: ReactNode;
  /** Makes the tile its own link (and tab stop) to the lot; needs the strip's `Link`. */
  link?: { href: string; label: string };
};

type StripLinkProps = { href: string; "aria-label": string; className?: string };

export type LotPreviewStripProps = {
  items: readonly LotPreviewStripItem[];
  /** Lots beyond the pictures shown, as a "+N" tile; 0 or less shows none. A row card only. */
  moreCount?: number;
  /** A feature card shows its fifth picture from 768px; a row card shows four and the tile. */
  variant: "row" | "feature";
  className?: string;
  /**
   * The app's link component. Given, tiles that carry a `link` are real links raised above the
   * card's link layer, and the strip is no longer hidden from assistive technology.
   */
  Link?: ComponentType<StripLinkProps & { children: ReactNode }>;
};

/** What a strip's pictures are drawn across: a row card's thumbnail is a few percent of the page. */
export const LOT_PREVIEW_STRIP_SIZES = "(min-width:1024px) 7vw, (min-width:640px) 12vw, 22vw";

const ROW_ITEMS = 4;
const FEATURE_ITEMS = 5;

/** How many pictures a variant shows at most. */
export function lotPreviewStripLimit(variant: "row" | "feature"): number {
  return variant === "feature" ? FEATURE_ITEMS : ROW_ITEMS;
}

/** The strip's pictures sit in the one frame every lot card uses (its ground and inset), at 1:1. */
const STRIP_FRAME_STYLE = "wall";

/**
 * One square tile of the strip: the picture whole on the one mat, `alt=""` is the caller's. Shared
 * by the strip and by rows that caption and link their tiles (home's sale results).
 */
export function LotPreviewThumb({
  children,
  className,
}: { children: ReactNode; className?: string | undefined }) {
  const { inset } = lotCardMediaFrame(STRIP_FRAME_STYLE);
  return (
    <div
      data-lot-preview-thumb=""
      className={cn(
        lotCardMediaGroundClass(STRIP_FRAME_STYLE),
        "lax-card-media relative aspect-square overflow-hidden rounded-sm",
        className,
      )}
    >
      <div className={cn("absolute inset-0 [&_img]:!object-contain [&_img]:size-full", inset)}>
        {children}
      </div>
    </div>
  );
}

export function LotPreviewStrip({
  items,
  moreCount = 0,
  variant,
  className,
  Link,
}: LotPreviewStripProps) {
  const feature = variant === "feature";
  const shown = items.slice(0, lotPreviewStripLimit(variant));
  if (shown.length === 0) return null;
  const tile = !feature && moreCount > 0;
  const interactive = Boolean(Link) && shown.some((item) => item.link);
  return (
    <div
      data-lot-preview-strip={variant}
      aria-hidden={interactive ? undefined : "true"}
      className={cn(
        "m-0 grid gap-[6px]",
        // A row card always has five columns, so its pictures are the same size beside a card with a tile.
        // A feature card with only four pictures stays four wide: no empty fifth column.
        feature
          ? shown.length >= FEATURE_ITEMS
            ? "grid-cols-4 md:grid-cols-5"
            : "grid-cols-4"
          : "grid-cols-5",
        className,
      )}
    >
      {shown.map((item, index) => {
        const thumb = (
          <LotPreviewThumb
            // A feature card's fifth picture waits for 768px, where its row has the room.
            className={feature && index === FEATURE_ITEMS - 1 ? "hidden md:block" : undefined}
          >
            {item.picture}
          </LotPreviewThumb>
        );
        // An unlinked tile is the thumb itself, a direct grid item.
        if (!Link || !item.link) return <Fragment key={item.id}>{thumb}</Fragment>;
        return (
          <CardLinkRaised key={item.id}>
            <Link
              href={item.link.href}
              aria-label={item.link.label}
              className={cn("block rounded-sm", FOCUS_RING)}
            >
              {thumb}
            </Link>
          </CardLinkRaised>
        );
      })}
      {tile ? (
        <div
          data-lot-preview-more=""
          aria-hidden={interactive ? "true" : undefined}
          className="flex aspect-square items-center justify-center rounded-sm bg-surface-container font-body text-[13px] font-medium tabular-nums leading-none text-on-surface-variant"
        >
          +{moreCount}
        </div>
      ) : null}
    </div>
  );
}
