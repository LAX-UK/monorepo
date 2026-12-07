import { BidResponsiveImg } from "@/components/media/bid-responsive-img";
import { MediaImage } from "@/components/ui/media-image";
import { MARKETING_CARD_LIFT } from "@/lib/marketing/chrome";
import type {
  ResultsCover,
  ResultsFigures,
  ResultsRowVM,
  ResultsStripTile,
  ResultsStripVM,
} from "@/lib/marketing/results-page.vm";
import { bidCardSrcSet } from "@/lib/media/bid-image-src-set";
import {
  CARD_LINK_CARD,
  CardLink,
  CardLinkCue,
  CardLinkRaised,
} from "@auction/marketing-ui/card-link";
import {
  LOT_PREVIEW_STRIP_SIZES,
  LotPreviewThumb,
} from "@auction/marketing-ui/lot-media/lot-preview-strip";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { cn } from "@auction/ui/lib/utils";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

const FIGURE_LABEL = "text-lax-12 text-lax-muted";
const FIGURE_VALUE = "text-lax-16 font-semibold text-lax-fg tabular-nums";

/** The sale's top works side by side; a hatched placeholder holds the place when there are none. */
function Covers({
  covers,
  title,
  priority,
}: { covers: readonly ResultsCover[]; title: string; priority: boolean }) {
  const slots: (ResultsCover | null)[] = [covers[0] ?? null, covers[1] ?? covers[0] ?? null];
  return (
    <div aria-hidden className="flex w-full max-w-60 gap-2 md:w-60">
      {slots.map((cover, index) => (
        <div
          // The same cover can fill both slots for a sale with one image.
          key={`${cover?.url ?? "none"}-${index}`}
          className="relative aspect-[4/5] min-w-0 flex-1 overflow-hidden rounded-lax-menu bg-lax-paper"
        >
          <MediaImage
            src={cover?.url ?? null}
            alt={cover?.alt ?? title}
            label="Sale cover"
            className="absolute inset-0 size-full"
            imgClassName="size-full object-cover"
            sizes="120px"
            priority={priority && index === 0}
          />
        </div>
      ))}
    </div>
  );
}

function Figure({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className={FIGURE_LABEL}>{label}</dt>
      <dd className={muted ? "text-lax-16 text-lax-muted" : FIGURE_VALUE}>{value}</dd>
    </div>
  );
}

const FIGURE_GRID = "grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-[9rem_12rem]";

function Figures({ figures }: { figures: ResultsFigures }) {
  if (figures.state === "finalising") {
    return (
      <dl className={FIGURE_GRID}>
        <Figure label="Sold" value="To follow" muted />
        <Figure label="Total with premium" value="To follow" muted />
      </dl>
    );
  }
  return (
    <dl className={FIGURE_GRID}>
      <Figure label="Sold" value={figures.sold} />
      {figures.total ? <Figure label="Total with premium" value={figures.total} /> : null}
    </dl>
  );
}

const TILE_RING =
  "block rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A top lot: its label, the picture whole on the mat, and its price (or the ATG caption) under it. */
function StripTile({ tile }: { tile: ResultsStripTile }) {
  return (
    <li className="min-w-0">
      <p className="mb-1 truncate text-lax-12 text-lax-muted">{tile.label}</p>
      <CardLinkRaised className="[&_:is(a,button)]:min-h-0 [&_:is(a,button)]:min-w-0">
        <Link href={tile.href} aria-label={tile.name} className={TILE_RING}>
          <LotPreviewThumb>
            <BidResponsiveImg
              src={tile.imageUrl}
              srcSet={bidCardSrcSet(tile.imageUrl)}
              sizes={LOT_PREVIEW_STRIP_SIZES}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-contain"
            />
          </LotPreviewThumb>
          {tile.price ? (
            <span className="mt-1.5 block text-lax-16 font-semibold text-lax-fg tabular-nums">
              {tile.price}
            </span>
          ) : tile.caption ? (
            <span className="mt-1.5 block text-lax-12 text-lax-muted">{tile.caption}</span>
          ) : null}
        </Link>
      </CardLinkRaised>
    </li>
  );
}

/** The top lots as small tiles, up to four; nothing when no lot has a picture. */
function Strip({ strip }: { strip: ResultsStripVM }) {
  if (strip.tiles.length === 0) return null;
  return (
    <ul
      data-results-strip=""
      className="m-0 grid list-none grid-cols-4 gap-2 p-0 md:w-[22rem] md:shrink-0 md:gap-3"
    >
      {strip.tiles.map((tile) => (
        <StripTile key={tile.lotId} tile={tile} />
      ))}
    </ul>
  );
}

/**
 * `priority` is for the first row of the page: its first cover is what the page paints largest.
 *
 * `strip` is opt-in (home's Recent results): it swaps the covers for the sale's top lots as
 * priced tiles, makes the whole row one link (the title, `CardLink`) with a quieter action, and
 * lifts on hover. Without it the row is the Results page's, unchanged.
 */
export function ResultsSaleRow({
  row,
  priority = false,
  strip,
}: { row: ResultsRowVM; priority?: boolean; strip?: ResultsStripVM }) {
  const finalising = row.figures.state === "finalising";
  if (strip) return <StripRow row={row} strip={strip} />;
  return (
    <li className="min-w-0 rounded-lax-card border border-lax-line bg-lax-surface p-4 md:p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
        <Covers covers={row.covers} title={row.title} priority={priority} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="min-w-0 font-lax-display text-lax-20 font-semibold text-balance text-lax-fg">
                <Link
                  href={row.href}
                  className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-lax-focus"
                >
                  {row.title}
                </Link>
              </h2>
              {finalising ? (
                <StatusBadge tone="neutral" shape="dot">
                  Finalising
                </StatusBadge>
              ) : null}
            </div>
            <p className="text-lax-14 text-lax-muted">{row.endedLabel}</p>
          </div>
          <Figures figures={row.figures} />
        </div>
        <ButtonLink
          Link={Link}
          href={row.href}
          variant={finalising ? "secondary" : "primary"}
          className="w-full md:w-auto md:shrink-0"
          aria-label={`${row.actionLabel}: ${row.title}`}
        >
          {row.actionLabel}
        </ButtonLink>
      </div>
    </li>
  );
}

function StripRow({ row, strip }: { row: ResultsRowVM; strip: ResultsStripVM }) {
  return (
    <li
      className={cn(
        "min-w-0 rounded-lax-card border border-lax-line bg-lax-surface",
        CARD_LINK_CARD,
        MARKETING_CARD_LIFT,
      )}
    >
      <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:gap-8 md:p-5">
        <div className="flex min-w-0 flex-col gap-3 md:flex-1">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h3 className="m-0 min-w-0 font-lax-display text-lax-20 font-semibold text-balance text-lax-fg">
              <CardLink href={row.href}>{row.title}</CardLink>
            </h3>
            <p className="m-0 text-lax-14 text-lax-muted">{row.endedLabel}</p>
          </div>
          <Figures figures={row.figures} />
        </div>
        <Strip strip={strip} />
        <CardLinkCue
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "hidden md:inline-flex md:shrink-0",
          )}
        >
          {row.actionLabel}
        </CardLinkCue>
      </div>
      <CardLinkCue className="flex items-center justify-between border-t border-lax-line px-4 py-3 text-lax-14 font-semibold text-lax-fg md:hidden">
        <span>{row.actionLabel}</span>
        <ChevronRight aria-hidden className="size-4" />
      </CardLinkCue>
    </li>
  );
}
