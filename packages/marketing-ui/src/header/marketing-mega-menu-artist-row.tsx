import type { ReactNode } from "react";
import { MarketingArtistCard } from "../marketing-artist-card.js";
import {
  MEGA_MENU_TILE_ROW_MAX_TILES,
  MarketingMegaMenuTileRow,
} from "./marketing-mega-menu-tile-row.js";

/** The most tiles the row draws; CSS hides the ones that do not fit the width. */
export const MEGA_MENU_ARTIST_ROW_MAX_TILES = MEGA_MENU_TILE_ROW_MAX_TILES;

export type MarketingMegaMenuArtistTile = {
  id: string;
  href: string;
  name: string;
  /** The line under the name, e.g. "Swiss · b. 1956" or "Brand". */
  detail?: string | null;
  /** The artist's portrait: a picture that fills the frame. */
  portrait?: ReactNode;
  /** A representative work, shown whole on the work mat when there is no portrait. */
  work?: ReactNode;
};

export type MarketingMegaMenuArtistRowProps = {
  /** The row's heading, e.g. "Featured artists". It also names the list. */
  heading: string;
  viewAllHref: string;
  viewAllLabel: string;
  tiles: readonly MarketingMegaMenuArtistTile[];
  /** Ties the list to its heading. Generated when left out, so rows on one page never share an id. */
  headingId?: string;
};

/**
 * The Artists menu's tile row: the generic tile row with the shared artist card in menu density
 * plugged in. Everything about layout, counts and states lives in `MarketingMegaMenuTileRow`.
 */
export function MarketingMegaMenuArtistRow({
  heading,
  viewAllHref,
  viewAllLabel,
  tiles,
  headingId,
}: MarketingMegaMenuArtistRowProps) {
  return (
    <MarketingMegaMenuTileRow
      heading={heading}
      viewAllHref={viewAllHref}
      viewAllLabel={viewAllLabel}
      testId="mega-menu-artist-row"
      {...(headingId ? { headingId } : {})}
    >
      {tiles.map((tile) => (
        <MarketingArtistCard
          key={tile.id}
          density="menu"
          href={tile.href}
          name={tile.name}
          facts={tile.detail ?? null}
          portrait={tile.portrait}
          work={tile.work}
          linkAttributes={{ "data-megamenu-link": "" }}
        />
      ))}
    </MarketingMegaMenuTileRow>
  );
}
