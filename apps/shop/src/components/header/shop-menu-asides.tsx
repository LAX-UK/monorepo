import {
  type ShopMenuImageResolver,
  shopMenuTilePicture,
  shopTilePictureSrc,
} from "@/components/header/shop-menu-tile-picture";
import type { ShopMenuTiles } from "@/lib/header-menus/shop-menu-catalogue";
import type { ShopMenuTile } from "@/lib/header-menus/shop-menu-tiles";
import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "@auction/marketing-ui/header/marketing-mega-menu-artist-row";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
import { marketingArtistInitials } from "@auction/marketing-ui/marketing-artist-initials";
import type { ReactNode } from "react";

const MENU_LINK = { "data-megamenu-link": "" } as const;

/** Editions' categories row, drawn on the server (no client code). */
export function EditionsMenuAside({
  tiles,
  resolveImage,
}: { tiles: readonly ShopMenuTile[]; resolveImage: ShopMenuImageResolver }) {
  return (
    <MarketingMegaMenuTileRow
      heading="Categories"
      viewAllHref="/artworks"
      viewAllLabel="View all editions"
      testId="editions-menu-tile-row"
    >
      {tiles.map((tile) => {
        const { node, onMat } = shopMenuTilePicture(tile, { resolveImage });
        return (
          <MarketingMenuTile
            key={tile.id}
            href={tile.href}
            title={tile.title}
            picture={node}
            onMat={onMat}
            lines={[tile.line]}
            linkAttributes={MENU_LINK}
          />
        );
      })}
    </MarketingMegaMenuTileRow>
  );
}

/**
 * The shared artist card's view of a tile, as lax bid maps it: a portrait fills the frame, a work
 * sits on the mat, and with no usable picture the card draws its own initials placeholder.
 */
function toMegaMenuArtistTile(
  tile: ShopMenuTile,
  resolveImage: ShopMenuImageResolver,
): MarketingMegaMenuArtistTile {
  const { picture } = tile;
  const address = picture.kind === "none" ? null : resolveImage(picture.url);
  const src = address ? shopTilePictureSrc(address) : null;
  const base = { id: tile.id, href: tile.href, name: tile.title, detail: tile.line };
  if (!src) return base;
  return picture.kind === "work"
    ? { ...base, work: <MenuTilePicture fit="work" src={src} /> }
    : {
        ...base,
        portrait: (
          <MenuTilePicture
            fit="cover"
            src={src}
            monogram={marketingArtistInitials(tile.title)}
            title={tile.title}
          />
        ),
      };
}

/** Artists' row on the shared artist card, drawn on the server (no client code). */
export function ArtistsMenuAside({
  tiles,
  resolveImage,
}: { tiles: readonly ShopMenuTile[]; resolveImage: ShopMenuImageResolver }) {
  return (
    <MarketingMegaMenuArtistRow
      heading="Featured artists"
      viewAllHref="/artists"
      viewAllLabel="View all artists"
      tiles={tiles.map((tile) => toMegaMenuArtistTile(tile, resolveImage))}
    />
  );
}

/**
 * The server-drawn panel content by section id. A menu with no tiles has no entry, so the header
 * leaves that panel as today's plain list.
 */
export function buildShopMenuAsides(
  tiles: ShopMenuTiles,
  resolveImage: ShopMenuImageResolver,
): Record<string, ReactNode> {
  return {
    ...(tiles.editions
      ? { editions: <EditionsMenuAside tiles={tiles.editions} resolveImage={resolveImage} /> }
      : {}),
    ...(tiles.artists
      ? { artists: <ArtistsMenuAside tiles={tiles.artists} resolveImage={resolveImage} /> }
      : {}),
  };
}
