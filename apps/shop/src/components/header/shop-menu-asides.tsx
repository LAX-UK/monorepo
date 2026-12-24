import {
  type ShopMenuImageResolver,
  shopMenuTilePicture,
} from "@/components/header/shop-menu-tile-picture";
import type { ShopMenuTile } from "@/lib/header-menus/shop-menu-tiles";
import type { ShopMenuTiles } from "@/lib/header-menus/shop-menu-tiles.composer";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";
import type { ReactNode } from "react";

const MENU_LINK = { "data-megamenu-link": "" } as const;

function TileRow({
  heading,
  tiles,
  person,
  resolveImage,
  testId,
}: {
  heading: string;
  tiles: readonly ShopMenuTile[];
  person: boolean;
  resolveImage: ShopMenuImageResolver;
  testId: string;
}) {
  return (
    <MarketingMegaMenuTileRow heading={heading} testId={testId}>
      {tiles.map((tile) => {
        const { node, onMat } = shopMenuTilePicture(tile, { person, resolveImage });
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

/** Editions' categories row, drawn on the server (no client code). */
export function EditionsMenuAside({
  tiles,
  resolveImage,
}: { tiles: readonly ShopMenuTile[]; resolveImage: ShopMenuImageResolver }) {
  return (
    <TileRow
      heading="Categories"
      tiles={tiles}
      person={false}
      resolveImage={resolveImage}
      testId="editions-menu-tile-row"
    />
  );
}

/** Artists' row, drawn on the server (no client code). */
export function ArtistsMenuAside({
  tiles,
  resolveImage,
}: { tiles: readonly ShopMenuTile[]; resolveImage: ShopMenuImageResolver }) {
  return (
    <TileRow
      heading="Artists"
      tiles={tiles}
      person
      resolveImage={resolveImage}
      testId="artists-menu-tile-row"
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
