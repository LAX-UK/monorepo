import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";
import { Children, type ReactNode, isValidElement, useId } from "react";

/** The most tiles the row draws; CSS hides the ones that do not fit the width. */
export const MEGA_MENU_TILE_ROW_MAX_TILES = 6;

/**
 * Which tiles each width shows: 4 from 1024px, 5 from 1280px, 6 from 1440px. Every tile is drawn
 * and the extras are hidden with `display: none`, so a hidden tile fetches no picture and the
 * count needs no script.
 */
export const TILE_VISIBILITY_CLASSES = [
  "",
  "",
  "",
  "",
  "hidden xl:block",
  "hidden min-[1440px]:block",
] as const;

export type MarketingMegaMenuTileRowProps = {
  /** The row's heading, e.g. "Featured artists". It also names the list. */
  heading: string;
  /** The "view all" link beside the heading. Leave both out when the row has nowhere to lead. */
  viewAllHref?: string;
  viewAllLabel?: string;
  /** One element per tile, each with a stable `key`. Cards own their markup; the row owns layout. */
  children: ReactNode;
  /** Ties the list to its heading. Generated when left out, so rows on one page never share an id. */
  headingId?: string;
  /** Test id of the row's root. */
  testId?: string;
};

/**
 * The tile block of a header menu panel: a heading with a "view all" link beside it, then up to
 * six tiles. It knows nothing about what a tile shows, so any menu adds an adapter that draws its
 * own cards, never a branch here. It has no client code, so a server component can draw it and
 * hand it to the header bar as the section's `aside`. Fewer tiles sit at the left at their normal
 * size. With no tiles it draws nothing; leave the section's `aside` unset then, so the panel stays
 * a plain list.
 */
export function MarketingMegaMenuTileRow({
  heading,
  viewAllHref,
  viewAllLabel,
  children,
  headingId,
  testId = "mega-menu-tile-row",
}: MarketingMegaMenuTileRowProps) {
  const generatedId = useId();
  const tiles = Children.toArray(children).filter(isValidElement);
  if (tiles.length === 0) return null;
  const labelId = headingId ?? generatedId;
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid={testId}>
      <div className="flex items-baseline gap-6">
        <h3 id={labelId} className="font-label text-xs font-semibold text-on-surface-variant">
          {heading}
        </h3>
        {viewAllHref && viewAllLabel ? (
          <Link
            href={viewAllHref}
            data-megamenu-link
            className={cn(
              "rounded-sm font-label text-[13px] font-semibold leading-4 text-brand-900 underline-offset-4 transition-colors hover:underline motion-reduce:transition-none dark:text-on-surface",
              FOCUS_RING,
            )}
          >
            {viewAllLabel}
          </Link>
        ) : null}
      </div>
      <ul aria-labelledby={labelId} className="flex gap-4 xl:gap-6">
        {tiles.slice(0, MEGA_MENU_TILE_ROW_MAX_TILES).map((tile, index) => (
          <li key={tile.key} className={cn("shrink-0", TILE_VISIBILITY_CLASSES[index])}>
            {tile}
          </li>
        ))}
      </ul>
    </div>
  );
}
