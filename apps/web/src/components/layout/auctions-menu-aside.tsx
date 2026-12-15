import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import type {
  MenuAuctionPicture,
  MenuAuctionTile,
  MenuAuctions,
  MenuAuctionsKind,
} from "@/lib/marketing/menu-auctions";
import { calendarSalesHref } from "@/lib/marketing/sales-calendar-params";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";
import { LiveBadge } from "@auction/ui/components/live-badge";

/** The picture is fetched at 2x the menu tile's 152px frame. */
const TILE_PICTURE_WIDTH = 384;

/** What the row says and where it leads, by what it holds (design 2.1). */
const ROW_BY_KIND: Record<
  MenuAuctionsKind,
  { heading: string; viewAllLabel: string; viewAllHref: () => string }
> = {
  live: {
    heading: "Live now",
    viewAllLabel: "View live auctions",
    viewAllHref: () => calendarSalesHref({ tab: "live" }),
  },
  mixed: {
    heading: "Live and coming up",
    viewAllLabel: "Auction calendar",
    viewAllHref: () => "/sales",
  },
  "coming-up": {
    heading: "Coming up",
    viewAllLabel: "Auction calendar",
    viewAllHref: () => "/sales",
  },
  results: {
    heading: "Recent results",
    viewAllLabel: "All results",
    viewAllHref: () => "/results",
  },
};

/** Where the image route serves the picture from, or null when it cannot resize it. */
function tilePictureSrc(url: string): string | null {
  const set = nextImageSrcSet(resolveMediaSrc(url), [TILE_PICTURE_WIDTH]);
  return set ? set.replace(/ \d+w$/, "") : null;
}

/** A cover fills the frame at its focal point, a lot sits whole on the mat, else the hatch. */
function tilePicture(picture: MenuAuctionPicture, title: string) {
  const src = picture.kind === "none" ? null : tilePictureSrc(picture.src);
  if (!src) return { node: <MenuTilePicture fit="none" title={title} />, onMat: false };
  if (picture.kind === "cover") {
    return {
      node: <MenuTilePicture fit="cover" src={src} focal={picture.focal} title={title} />,
      onMat: false,
    };
  }
  return { node: <MenuTilePicture fit="work" src={src} />, onMat: true };
}

function AuctionTile({ tile }: { tile: MenuAuctionTile }) {
  const { node, onMat } = tilePicture(tile.picture, tile.title);
  return (
    <MarketingMenuTile
      href={tile.href}
      title={tile.title}
      picture={node}
      onMat={onMat}
      status={tile.isLive ? <LiveBadge /> : undefined}
      lines={[tile.line1, tile.line2]}
      linkAttributes={{ "data-megamenu-link": "" }}
    />
  );
}

/**
 * The Auctions panel's sale tiles, drawn on the server so the pictures add no code to the pages
 * that carry the header. The times are the server's text at render: the panel adds no clock.
 */
export function AuctionsMenuAside({ auctions }: { auctions: MenuAuctions }) {
  const row = ROW_BY_KIND[auctions.kind];
  return (
    <MarketingMegaMenuTileRow
      heading={row.heading}
      viewAllHref={row.viewAllHref()}
      viewAllLabel={row.viewAllLabel}
      testId="auctions-menu-tile-row"
    >
      {auctions.tiles.map((tile) => (
        <AuctionTile key={tile.id} tile={tile} />
      ))}
    </MarketingMegaMenuTileRow>
  );
}

/**
 * Puts the sale tiles beside the Auctions links. With nothing to show the sections come back as
 * they are, so the panel stays today's plain list.
 */
export function withAuctionsMenuAside(
  sections: MegaMenuSection[],
  auctions: MenuAuctions | null,
): MegaMenuSection[] {
  if (!auctions || auctions.tiles.length === 0) return sections;
  const aside = <AuctionsMenuAside auctions={auctions} />;
  return sections.map((section) => (section.id === "auctions" ? { ...section, aside } : section));
}
