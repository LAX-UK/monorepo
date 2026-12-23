import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { VISITOR_ALERTS_HREF } from "@/lib/marketing/mega-menu-catalog";
import type {
  MenuAuctionPicture,
  MenuAuctionTile,
  MenuAuctions,
  MenuAuctionsKind,
} from "@/lib/marketing/menu-auctions";
import { calendarSalesHref } from "@/lib/marketing/sales-calendar-params";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import { FOCUS_RING } from "@auction/branding";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/** The picture is fetched at 2x the menu tile's 152px frame. */
const TILE_PICTURE_WIDTH = 384;

/** What the row says and where it leads, by what it holds (design 2.1). */
const ROW_BY_KIND: Record<
  MenuAuctionsKind,
  { heading: string; view?: { label: string; href: string } }
> = {
  live: {
    heading: "Live now",
    view: { label: "View live auctions", href: calendarSalesHref({ tab: "live" }) },
  },
  mixed: { heading: "Live and coming up", view: { label: "Auction calendar", href: "/sales" } },
  "coming-up": { heading: "Coming up", view: { label: "Auction calendar", href: "/sales" } },
  // No view-all: there is no departments index page to lead to (only /departments/<slug>).
  departments: { heading: "Departments" },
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
      status={tile.isLive || tile.line1 ? <FirstLine tile={tile} /> : undefined}
      lines={[tile.line2]}
      linkAttributes={{ "data-megamenu-link": "" }}
    />
  );
}

/**
 * The quiet line under the departments row: no sale is open, and the one thing to do about it.
 * Muted like the tiles' own lines; the link is the menu's "Auction alerts" link.
 */
function QuietLine() {
  return (
    <p
      className="m-0 flex flex-wrap items-baseline gap-x-2 font-body text-xs leading-4 text-on-surface-variant"
      data-testid="auctions-menu-quiet-line"
    >
      <span>No sales open right now.</span>
      <Link
        href={VISITOR_ALERTS_HREF}
        data-megamenu-link
        className={cn(
          "rounded-sm font-label font-semibold text-on-surface underline underline-offset-4 hover:no-underline",
          FOCUS_RING,
        )}
      >
        Get auction alerts
      </Link>
    </p>
  );
}

/**
 * The Auctions panel's tiles: sales while any are live or coming up, else the departments with
 * the quiet line. Drawn on the server so the pictures add no code to the pages that carry the
 * header. The times are fixed moments, not countdowns, so cached text never goes stale and the
 * panel adds no clock.
 */
export function AuctionsMenuAside({ auctions }: { auctions: MenuAuctions }) {
  const row = ROW_BY_KIND[auctions.kind];
  const tiles = (
    <MarketingMegaMenuTileRow
      heading={row.heading}
      {...(row.view ? { viewAllHref: row.view.href, viewAllLabel: row.view.label } : {})}
      testId="auctions-menu-tile-row"
    >
      {auctions.tiles.map((tile) => (
        <AuctionTile key={tile.id} tile={tile} />
      ))}
    </MarketingMegaMenuTileRow>
  );
  if (auctions.kind !== "departments") return tiles;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {tiles}
      <QuietLine />
    </div>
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
