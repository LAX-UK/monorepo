import { type LinkComponent, PlainLink, Skeleton, StatusBadge } from "@auction/ui/lax";
import { formatCount } from "@auction/ui/lax/helpers";
import { ChevronRight } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { StaffButtonLink } from "../primitives/button-link.js";
import { HomePieceError, type HomePieceState } from "./home-piece-states.js";
import { StaffPicture } from "./staff-picture.js";

export type LiveSale = {
  id: string;
  title: string;
  department: string;
  /** The sale's cover picture; a hatched placeholder when null. */
  cover: string | null;
  /** When the first lot closes (ISO), while no lot has started closing yet. */
  firstLotClosesAt?: string;
  /** The lot closing now, once lots have started to close. */
  lot?: {
    /** Its position in the sale: the 17 of "Lot 17 of 180". */
    number: number;
    /** How many lots the sale has. */
    of: number;
  };
  /** Lots sold so far, once lots have started to close: "16 sold". */
  sold?: number;
  /** Bids so far. */
  bids: number;
  /** Bidders registered or active. */
  bidders: number;
  /** Hammer so far, already formatted. Leave out without finance access, or before any lot closes. */
  hammer?: string;
  /** When lots start to close, already formatted: "18:00 GMT". Shown before the first lot closes. */
  closesFrom?: string;
  /**
   * The status line, when the caller keeps it up to date itself (a ticking countdown). Without
   * it the banner words the status from `now`.
   */
  status?: React.ReactNode;
  /** The sale's own page: "View sale", in every variant. */
  href?: string;
  /** The sale's console: "Open console", shown only when the banner's `canOpenConsole` is set. */
  consoleHref?: string;
};

/** The most sales the banner shows. */
export const LIVE_SALE_BANNER_MAX = 3;

/** Body height of the card in every state: one row (a 56px picture and 12px above and below). */
const ROW_HEIGHT = "min-h-20";

/**
 * A time left, as the banner words it: hours and minutes ("3h 28m") until the last hour, then
 * minutes and seconds ("42m 10s", "9s"). Null once it has run out.
 */
export function formatLiveCountdown(ms: number): string | null {
  const total = Math.floor(ms / 1000);
  if (total <= 0) return null;
  if (total >= 24 * 3600) {
    return `${Math.floor(total / 86400)}d ${Math.floor((total % 86400) / 3600)}h`;
  }
  if (total >= 3600) return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

const HOUR_MS = 3_600_000;

/** "Lot 17 of 180 · closing now": the status of a sale whose lots are closing. */
export function liveLotStatus(lot: { number: number; of: number }): string {
  return `Lot ${formatCount(lot.number)} of ${formatCount(lot.of)} · closing now`;
}

/**
 * Where a sale is, in words: "First lot closes in 3h 28m · 18:00 GMT" before the first lot (and
 * "First lot closes in 42m 18s", with no time, in the final hour), then "Lot 17 of 180 · closing now".
 */
export function liveSaleStatus(sale: LiveSale, now: Date): string {
  if (sale.lot) return liveLotStatus(sale.lot);
  if (sale.firstLotClosesAt) {
    const msLeft = Date.parse(sale.firstLotClosesAt) - now.getTime();
    const left = formatLiveCountdown(msLeft);
    if (!left) return "First lot closing now";
    return sale.closesFrom && msLeft >= HOUR_MS
      ? `First lot closes in ${left} · ${sale.closesFrom}`
      : `First lot closes in ${left}`;
  }
  return "Live now";
}

/** Busiest first: most bids, then most bidders, then by title so the order is stable. */
export function busiestFirst(sales: readonly LiveSale[]): LiveSale[] {
  return [...sales].sort(
    (a, b) => b.bids - a.bids || b.bidders - a.bidders || a.title.localeCompare(b.title),
  );
}

/**
 * "1,240 bids · 318 bidders"; once lots close, "16 sold · Hammer so far £213k · 1,412 bids · 324
 * bidders" (the hammer only when the caller has it).
 */
export function liveSaleFigures(sale: LiveSale): string {
  const parts: string[] = [];
  if (sale.sold !== undefined) parts.push(`${formatCount(sale.sold)} sold`);
  if (sale.hammer) parts.push(`Hammer so far ${sale.hammer}`);
  parts.push(
    `${formatCount(sale.bids)} ${sale.bids === 1 ? "bid" : "bids"}`,
    `${formatCount(sale.bidders)} ${sale.bidders === 1 ? "bidder" : "bidders"}`,
  );
  return parts.join(" · ");
}

/** The live dot: the kit's opacity breath, every `--staff-motion-live-pulse` (2 seconds); it holds still under reduced motion. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-live-dot
      className={cn(
        "lax-live-dot-pulse size-1.5 shrink-0 rounded-full bg-staff-live-dot [--lax-motion-pulse:var(--staff-motion-live-pulse)]",
        className,
      )}
    />
  );
}

/** The "Live" tag: the kit's badge with its live dot, pulsing every 2 seconds. */
function LiveTag() {
  return (
    <StatusBadge tone="live" live className="[--lax-motion-pulse:var(--staff-motion-live-pulse)]">
      Live
    </StatusBadge>
  );
}

/** The quiet line's height in every state. */
const LINE_HEIGHT = "min-h-11";

function SaleRowSkeleton() {
  return (
    <li
      aria-hidden
      className={cn(
        "flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:gap-4",
        ROW_HEIGHT,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Skeleton className="size-14 shrink-0 rounded-staff-sm" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3.5 w-40 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-4 w-44 max-w-full shrink-0" />
    </li>
  );
}

/** The separator between the quiet line's parts: kept with the part before it when the line wraps. */
function Sep() {
  return <span aria-hidden>{"\u00a0· "}</span>;
}

/**
 * The Live now strip: one row per sale that is live, busiest first, up to three, with where the
 * sale is, "1,240 bids · 318 bidders" and, only when the caller has them, the hammer. The
 * actions follow the viewer, not the row: with `canOpenConsole` every row has Open console and
 * View sale, without it every row has View sale only, so the figures stay in one column. A
 * fourth live sale becomes a "1 more live sale" link to the saleroom (or the sale list). Draws
 * nothing when no sale is live. For people without saleroom access, `variant="quiet"` is one line.
 */
export function LiveSaleBanner({
  sales,
  now,
  Link = PlainLink,
  title = "Live now",
  headingLevel = 2,
  variant = "full",
  canOpenConsole = false,
  saleroomHref,
  salesHref,
  totalLive,
  state = "ready",
  retry,
  className,
}: {
  sales: readonly LiveSale[];
  /** The clock the countdowns count from. */
  now: Date;
  /** Used for the actions and the links. */
  Link?: LinkComponent;
  title?: string;
  /** The level of each sale's title, so the page's heading order holds: 2 under the page title. */
  headingLevel?: 2 | 3 | 4;
  /** `quiet` is one line with only View sale, for people without saleroom access. */
  variant?: "full" | "quiet";
  /** Whether the viewer may open the console: the permission is the viewer's, so it is given once. */
  canOpenConsole?: boolean;
  /** The saleroom: the "N more live sales" link goes here, and the error names it. */
  saleroomHref?: string;
  /** The sale list: where "N more live sales" goes when there is no saleroom link. */
  salesHref?: string;
  /**
   * How many sales are live in all, when the page knows it from somewhere other than `sales`
   * (which may hold only some of them): "N more live sales" counts from this.
   */
  totalLive?: number;
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  className?: string;
}) {
  const frame = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  const quiet = variant === "quiet";
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frame}>
        {quiet ? (
          <div aria-hidden className={cn("flex items-center px-4 py-2", LINE_HEIGHT)}>
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
        ) : (
          <ul>
            <SaleRowSkeleton />
          </ul>
        )}
      </section>
    );
  }
  if (state === "error") {
    return (
      <section aria-label={title} className={frame}>
        <HomePieceError
          title={title}
          listName={saleroomHref ? "saleroom" : "sales list"}
          {...(saleroomHref || salesHref ? { listHref: saleroomHref ?? salesHref } : {})}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName={quiet ? LINE_HEIGHT : ROW_HEIGHT}
          compact={quiet}
        />
      </section>
    );
  }
  const ordered = busiestFirst(sales);
  if (ordered.length === 0) return null;
  if (quiet) {
    const [first] = ordered as [LiveSale, ...LiveSale[]];
    const others = Math.max(totalLive ?? 0, ordered.length) - 1;
    return (
      <section
        aria-label={title}
        className={cn(
          frame,
          "flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-staff-sm text-staff-fg",
          LINE_HEIGHT,
        )}
      >
        <LiveTag />
        <p className="min-w-0">
          {first.title} is live{others > 0 ? ` and ${others} more` : ""}
          {first.closesFrom ? (
            <>
              <Sep />
              closing from {first.closesFrom}
            </>
          ) : null}
          {first.href ? (
            <>
              <Sep />
              <Link
                href={first.href}
                className="staff-focus rounded-staff-xs font-medium text-staff-fg underline"
              >
                View sale
              </Link>
            </>
          ) : null}
        </p>
      </section>
    );
  }
  const shown = ordered.slice(0, LIVE_SALE_BANNER_MAX);
  const hidden = Math.max(totalLive ?? 0, ordered.length) - shown.length;
  const moreHref = saleroomHref ?? salesHref;
  const Heading = `h${headingLevel}` as const;
  return (
    <section aria-label={title} className={frame}>
      {/* From 768px the rows share three columns (the sale, the figures, the actions), so the
          figures line up from one row to the next. */}
      <ul className="divide-y divide-staff-line-subtle md:grid md:grid-cols-[minmax(0,1fr)_max-content_max-content]">
        {shown.map((sale) => (
          <li
            key={sale.id}
            className={cn(
              "flex flex-col gap-3 px-4 py-3 md:grid md:grid-cols-subgrid md:col-span-3 md:items-center md:gap-x-4",
              ROW_HEIGHT,
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <StaffPicture
                src={sale.cover}
                alt=""
                title={sale.title}
                decorative
                className="size-14 shrink-0 rounded-staff-sm border border-staff-line bg-staff-sunken"
                imgClassName="object-cover"
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <LiveTag />
                  <Heading className="min-w-0 font-staff text-staff-md font-semibold text-staff-fg">
                    {sale.title}
                  </Heading>
                </div>
                <p className="text-staff-xs text-staff-muted">{sale.department}</p>
                <p className="text-staff-sm text-staff-fg">
                  {sale.status ?? liveSaleStatus(sale, now)}
                </p>
              </div>
            </div>
            <p className="text-staff-sm tabular-nums text-staff-fg md:text-right">
              {liveSaleFigures(sale)}
            </p>
            <div className="flex flex-wrap gap-2">
              {canOpenConsole && sale.consoleHref ? (
                <StaffButtonLink
                  href={sale.consoleHref}
                  variant="primary"
                  size="sm"
                  Link={Link}
                  aria-label={`Open console for ${sale.title}`}
                >
                  Open console
                </StaffButtonLink>
              ) : null}
              {sale.href ? (
                <StaffButtonLink
                  href={sale.href}
                  variant="secondary"
                  size="sm"
                  Link={Link}
                  aria-label={`View sale, ${sale.title}`}
                >
                  View sale
                </StaffButtonLink>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {hidden > 0 && moreHref ? (
        <div className="flex min-h-11 items-center border-t border-staff-line-subtle px-4 py-2 text-staff-sm">
          <Link
            href={moreHref}
            className="staff-focus -mx-2 inline-flex min-h-11 items-center gap-1 rounded-staff-xs px-2 font-medium text-staff-fg hover:underline focus-visible:underline"
          >
            {hidden} more live {hidden === 1 ? "sale" : "sales"}
            <ChevronRight aria-hidden className="size-4 text-staff-subtle" />
          </Link>
        </div>
      ) : null}
    </section>
  );
}
