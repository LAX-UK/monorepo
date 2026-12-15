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
import { cn } from "@auction/ui/lib/utils";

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

const LIVE_TAG_CLASSES =
  "inline-flex h-5 w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--lax-radius-badge,9999px)] pr-2 pl-1.5 align-middle font-label text-xs leading-4 font-medium bg-[var(--lax-neutral-bg,var(--color-surface-container-high))] text-[var(--lax-neutral-fg,var(--color-on-surface-variant))]";

/**
 * The live badge, drawn here with the same markup and classes as the shared `LiveBadge`. The
 * shared badge's module also holds the check and alert icons, which are client components, and
 * pulling them in would add their code to every page that carries the header. This is the live
 * badge's dot cue only, so it adds nothing to the browser.
 */
function LiveTag() {
  return (
    <span className={cn(LIVE_TAG_CLASSES)} data-tone="neutral">
      <span
        className="inline-flex size-3.5 shrink-0 items-center justify-center"
        aria-hidden
        data-shape="dot"
      >
        <span
          className={cn(
            "size-1.5 rounded-full bg-current",
            "bg-[var(--lax-live-dot,currentColor)]",
            "lax-live-dot-pulse",
          )}
        />
      </span>
      <span className="inline-flex items-center">Live</span>
    </span>
  );
}

/**
 * Line 1 never loses its time (design 2.1): there is no ellipsis. The Live badge and the time
 * share the line while they fit; when they do not, the text drops under the badge, and a leading
 * "Closes" or "Opens" drops above the time rather than cutting it, as the time itself never
 * breaks across lines.
 */
function FirstLine({ tile }: { tile: MenuAuctionTile }) {
  const [, lead, time] = /^((?:Closes|Opens) )?(.*)$/.exec(tile.line1) ?? [];
  return (
    <p
      className="flex flex-wrap items-center gap-x-1 font-body text-xs leading-4 text-on-surface-variant"
      data-testid="auctions-menu-line-1"
    >
      {tile.isLive ? <LiveTag /> : null}
      {lead ? <span className="whitespace-nowrap">{lead.trim()}</span> : null}
      <span className="min-w-0 whitespace-nowrap">{time}</span>
    </p>
  );
}

function AuctionTile({ tile }: { tile: MenuAuctionTile }) {
  const { node, onMat } = tilePicture(tile.picture, tile.title);
  return (
    <MarketingMenuTile
      href={tile.href}
      title={tile.title}
      picture={node}
      onMat={onMat}
      status={<FirstLine tile={tile} />}
      lines={[tile.line2]}
      linkAttributes={{ "data-megamenu-link": "" }}
    />
  );
}

/**
 * The Auctions panel's sale tiles, drawn on the server so the pictures add no code to the pages
 * that carry the header. The times are fixed moments, not countdowns, so cached text never goes stale and the panel adds no clock.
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
