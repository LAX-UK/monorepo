import { MarketingSection } from "@/components/marketing/marketing-section";
import { SellCtaLink } from "@/components/marketing/sell-cta-link";
import { MediaImage } from "@/components/ui/media-image";
import { FOCUS_RING, MARKETING_CARD_LIFT, MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { SELL_SECTION_IDS } from "@/lib/marketing/sell-landing";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import { SELL_COLLECTION_PAGES } from "@/lib/sell-pages/sell-collection-pages";
import type { SellDepartmentTile } from "@/lib/sell-pages/sell-tiles";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

const TILE_CLASS = cn(
  "group flex h-full flex-col gap-3 rounded-lg border border-border-hairline bg-surface-container-lowest p-3",
  MARKETING_CARD_LIFT,
  FOCUS_RING,
);

function TileBody({ tile }: { tile: SellDepartmentTile }) {
  return (
    <>
      <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-lax-paper">
        <MediaImage
          src={resolveMediaSrc(tile.imageKey)}
          // alt: the tile's name beside it says what the department is
          alt=""
          label={tile.label}
          className="absolute inset-0 size-full"
          imgClassName="object-contain p-3"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
        />
      </div>
      <div className="min-w-0 space-y-0.5 px-1 pb-1">
        <p className="font-headline text-base font-medium text-on-surface">{tile.label}</p>
        {tile.examples ? (
          <p className="font-body text-sm text-on-surface-variant">{tile.examples}</p>
        ) : null}
      </div>
    </>
  );
}

/** One tile, one link: the department's selling page, or the form with the department chosen. */
function DepartmentTile({ tile }: { tile: SellDepartmentTile }) {
  if (tile.opensDepartmentPage) {
    return (
      <Link href={tile.href} data-testid={`sell-department-${tile.id}`} className={TILE_CLASS}>
        <TileBody tile={tile} />
      </Link>
    );
  }
  return (
    <SellCtaLink
      href={tile.href}
      source={`sell_dept_${tile.id}`}
      data-testid={`sell-department-${tile.id}`}
      className={TILE_CLASS}
    >
      <TileBody tile={tile} />
    </SellCtaLink>
  );
}

/** What we sell: a picture tile for each department, and a line for estates and companies. */
export function SellDepartmentTiles({ tiles }: { tiles: readonly SellDepartmentTile[] }) {
  return (
    <MarketingSection
      id={SELL_SECTION_IDS.departments}
      heading="What we sell"
      subtitle="Choose a department to see what we look for, or send a work straight away."
    >
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.id}>
            <DepartmentTile tile={tile} />
          </li>
        ))}
      </ul>
      <p
        data-testid="sell-collection-aside"
        className="mt-8 font-body text-base text-on-surface-variant"
      >
        Selling a collection or for a company?{" "}
        {SELL_COLLECTION_PAGES.map((page, index) => (
          <span key={page.id}>
            {index > 0 ? " or " : "See "}
            <Link href={page.href} className={MARKETING_PROSE_LINK}>
              {page.label}
            </Link>
          </span>
        ))}
        .
      </p>
    </MarketingSection>
  );
}
