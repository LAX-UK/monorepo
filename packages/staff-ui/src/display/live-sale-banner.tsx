import { type LinkComponent, PlainLink, Skeleton, StatusBadge } from "@auction/ui/lax";
import { formatCount } from "@auction/ui/lax/helpers";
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
  /** The lot closing now or next, once lots have started to close. */
  lot?: {
    /** Its position in the sale: the 17 of "Lot 17 of 180". */
    number: number;
    /** How many lots the sale has. */
    of: number;
    /** When it closes (ISO). Without it, only the position is shown. */
    closesAt?: string;
    /** It is closing right now (in its closing minutes), whatever the clock says. */
    closingNow?: boolean;
  };
  /** Bids so far. */
  bids: number;
  /** Bidders registered or active. */
  bidders: number;
  /** Hammer so far, already formatted. Leave out without finance access, or before any lot closes. */
  hammer?: string;
  /** For the quiet line: when lots start to close, already formatted: "18:00 GMT". */
  closesFrom?: string;
  /** The sale's own page, for the quiet line's "View sale". */
  href?: string;
  /** Up to two actions; leave out for people without saleroom access. */
  actions?: readonly { label: string; href: string; ariaLabel?: string }[];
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

/**
 * Where a sale is, in words: "First lot closes in 3h 28m" before the first lot, then "Lot 17 of
 * 180 · 42m 10s to close", and "Lot 17 of 180 · closing now" while a lot closes.
 */
export function liveSaleStatus(sale: LiveSale, now: Date): string {
  const nowMs = now.getTime();
  if (sale.lot) {
    const { number, of, closesAt, closingNow } = sale.lot;
    const place = `Lot ${formatCount(number)} of ${formatCount(of)}`;
    const left = closesAt ? formatLiveCountdown(Date.parse(closesAt) - nowMs) : null;
    if (closingNow || (closesAt && left === null)) return `${place} · closing now`;
    return left ? `${place} · ${left} to close` : place;
  }
  if (sale.firstLotClosesAt) {
    const left = formatLiveCountdown(Date.parse(sale.firstLotClosesAt) - nowMs);
    return left ? `First lot closes in ${left}` : "First lot closing now";
  }
  return "Live now";
}

/** Busiest first: most bids, then most bidders, then by title so the order is stable. */
export function busiestFirst(sales: readonly LiveSale[]): LiveSale[] {
  return [...sales].sort(
    (a, b) => b.bids - a.bids || b.bidders - a.bidders || a.title.localeCompare(b.title),
  );
}

/** "1,240 bids · 318 bidders", with the hammer after them when the caller has it. */
export function liveSaleFigures(sale: LiveSale): string {
  const parts = [
    `${formatCount(sale.bids)} ${sale.bids === 1 ? "bid" : "bids"}`,
    `${formatCount(sale.bidders)} ${sale.bidders === 1 ? "bidder" : "bidders"}`,
  ];
  if (sale.hammer) parts.push(`${sale.hammer} hammer so far`);
  return parts.join(" · ");
}

/** The live dot: the kit's opacity breath, every 2 seconds; it holds still under reduced motion. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-live-dot
      className={cn(
        "lax-live-dot-pulse size-1.5 shrink-0 rounded-full bg-staff-live-dot [--lax-motion-pulse:2s]",
        className,
      )}
    />
  );
}

/** The "Live" tag: the kit's badge with its live dot, pulsing every 2 seconds. */
function LiveTag() {
  return (
    <StatusBadge tone="live" live className="[--lax-motion-pulse:2s]">
      Live
    </StatusBadge>
  );
}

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

/**
 * The Live now strip: one row per sale that is live, busiest first, up to three, with where the
 * sale is, "1,240 bids · 318 bidders" and, only when the caller has them, the hammer and the
 * actions. A fourth live sale becomes a "1 more live sale" link to the saleroom. Draws nothing
 * when no sale is live. For people without saleroom access, `variant="quiet"` is one line.
 */
export function LiveSaleBanner({
  sales,
  now,
  Link = PlainLink,
  title = "Live now",
  headingLevel = 2,
  variant = "full",
  saleroomHref,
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
  /** `quiet` is one line with no actions, for people without saleroom access. */
  variant?: "full" | "quiet";
  /** The saleroom: the "N more live sales" link goes here, and the error names it. */
  saleroomHref?: string;
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  className?: string;
}) {
  const frame = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frame}>
        <ul>
          <SaleRowSkeleton />
        </ul>
      </section>
    );
  }
  if (state === "error") {
    return (
      <section aria-label={title} className={frame}>
        <HomePieceError
          title={title}
          listName="saleroom"
          {...(saleroomHref ? { listHref: saleroomHref } : {})}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName={ROW_HEIGHT}
        />
      </section>
    );
  }
  const ordered = busiestFirst(sales);
  if (ordered.length === 0) return null;
  if (variant === "quiet") {
    const [first] = ordered as [LiveSale, ...LiveSale[]];
    const others = ordered.length - 1;
    return (
      <section
        aria-label={title}
        className={cn(
          frame,
          "flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-staff-sm text-staff-fg",
        )}
      >
        <LiveTag />
        <span>
          <span aria-hidden>· </span>
          {first.title} is live
          {others > 0 ? ` and ${others} more` : ""}
        </span>
        {first.closesFrom ? (
          <span>
            <span aria-hidden>· </span>
            closing from {first.closesFrom}
          </span>
        ) : null}
        {first.href ? (
          <span>
            <span aria-hidden>· </span>
            <Link
              href={first.href}
              className="staff-focus rounded-staff-xs font-medium text-staff-fg underline"
            >
              View sale
            </Link>
          </span>
        ) : null}
      </section>
    );
  }
  const shown = ordered.slice(0, LIVE_SALE_BANNER_MAX);
  const hidden = ordered.length - shown.length;
  const Heading = `h${headingLevel}` as const;
  return (
    <section aria-label={title} className={frame}>
      <ul className="divide-y divide-staff-line-subtle">
        {shown.map((sale) => (
          <li
            key={sale.id}
            className={cn(
              "flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:gap-4",
              ROW_HEIGHT,
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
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
                <p className="text-staff-sm text-staff-fg">{liveSaleStatus(sale, now)}</p>
              </div>
            </div>
            <p className="shrink-0 text-staff-sm tabular-nums text-staff-fg md:text-right">
              {liveSaleFigures(sale)}
            </p>
            {sale.actions && sale.actions.length > 0 ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                {sale.actions.map((action, index) => (
                  <StaffButtonLink
                    key={action.href}
                    href={action.href}
                    variant={index === 0 ? "primary" : "secondary"}
                    size="sm"
                    {...(Link ? { Link } : {})}
                    {...(action.ariaLabel ? { "aria-label": action.ariaLabel } : {})}
                  >
                    {action.label}
                  </StaffButtonLink>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {hidden > 0 && saleroomHref ? (
        <div className="flex min-h-11 items-center border-t border-staff-line-subtle px-4 py-2 text-staff-sm">
          <Link
            href={saleroomHref}
            className="staff-focus -mx-2 inline-flex min-h-11 items-center rounded-staff-xs px-2 font-medium text-staff-fg hover:underline"
          >
            {hidden} more live {hidden === 1 ? "sale" : "sales"}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
