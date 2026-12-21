import type { LinkComponent } from "@auction/ui/lax";
import { cn } from "../lib/cn.js";
import { StaffButtonLink } from "../primitives/button-link.js";
import { StaffPicture } from "./staff-picture.js";

export type LiveSale = {
  id: string;
  title: string;
  department: string;
  /** The sale's cover picture; a hatched placeholder when null. */
  cover: string | null;
  /**
   * Where the sale is, worded by the caller: "First lot closes in 3h 28m", or
   * "Lot 17 of 180 · closing now" while a lot closes.
   */
  countdown: string;
  /** Bids so far, already formatted. */
  bids: string;
  /** Bidders registered or active, already formatted. */
  bidders: string;
  /** Hammer so far, already formatted. Leave out without finance access, or before any lot closes. */
  hammer?: string;
  /** Up to two actions; leave out for people without saleroom access. */
  actions?: readonly { label: string; href: string; ariaLabel?: string }[];
};

/** The most sales the banner shows. */
export const LIVE_SALE_BANNER_MAX = 3;

/** The live dot: the kit's opacity breath, every 2 seconds; it holds still under reduced motion. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-live-dot
      className={cn(
        "lax-live-dot-pulse size-1.5 shrink-0 rounded-full bg-staff-live-dot [animation-duration:2s]",
        className,
      )}
    />
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-staff-xs text-staff-muted">{label}</dt>
      <dd className="font-medium tabular-nums text-staff-fg">{value}</dd>
    </div>
  );
}

/**
 * The Live now strip: one row per sale that is live, up to three, with the countdown the caller
 * words, the bids and bidders so far and, only when the caller has them, the hammer and the
 * actions. Draws nothing when no sale is live.
 */
export function LiveSaleBanner({
  sales,
  Link,
  title = "Live now",
  className,
}: {
  sales: readonly LiveSale[];
  /** Used for the actions. */
  Link?: LinkComponent;
  title?: string;
  className?: string;
}) {
  const shown = sales.slice(0, LIVE_SALE_BANNER_MAX);
  if (shown.length === 0) return null;
  return (
    <section
      aria-label={title}
      className={cn("rounded-staff-lg border border-staff-line bg-staff-surface", className)}
    >
      <ul className="divide-y divide-staff-line-subtle">
        {shown.map((sale) => (
          <li
            key={sale.id}
            className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:gap-4"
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
                  <span className="inline-flex h-5 items-center gap-1 rounded-staff-xs bg-staff-neutral-bg pr-2 pl-1.5 text-staff-xs font-medium text-staff-neutral-fg">
                    <LiveDot />
                    Live
                  </span>
                  <h3 className="min-w-0 font-staff text-staff-md font-semibold text-staff-fg">
                    {sale.title}
                  </h3>
                </div>
                <p className="text-staff-xs text-staff-muted">{sale.department}</p>
                <p className="text-staff-sm text-staff-fg">{sale.countdown}</p>
              </div>
            </div>
            <dl className="flex shrink-0 gap-6 text-staff-sm md:justify-end">
              <Figure label="Bids" value={sale.bids} />
              <Figure label="Bidders" value={sale.bidders} />
              {sale.hammer ? <Figure label="Hammer so far" value={sale.hammer} /> : null}
            </dl>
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
    </section>
  );
}
