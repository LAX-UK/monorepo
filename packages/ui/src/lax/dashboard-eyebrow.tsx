import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import { formatMastheadDate } from "@auction/datetime/masthead";
import { cn } from "../lib/utils.js";
import { Skeleton } from "./skeleton.js";

/** The masthead line's type, shared with its loading skeleton so both are one line tall. */
const DASHBOARD_EYEBROW_CLASS = cn(
  "font-lax text-lax-12 leading-4 font-medium tracking-[0.02em] text-lax-muted",
  "in-data-[lax-density=client]:text-lax-13 in-data-[lax-density=client]:leading-4",
);

export type DashboardEyebrowProps = {
  /**
   * The moment whose London calendar day is shown. Compute `now` once per request in the server
   * component (or loader) and pass it down; never call `new Date()` in a client file, because the
   * server and the browser can disagree around midnight and hydration would mismatch. Keep the
   * page dynamic (not statically cached), or the day would be frozen at build or cache time.
   */
  date: Date;
  className?: string;
};

/**
 * The masthead line above a dashboard's `h1`: "Wednesday 9 December", the London day. A quiet
 * label, not a heading, so it is a plain paragraph and the title stays the page's only `h1`.
 * 12/16 in staff density, 13/16 on client pages; both read `data-lax-density` from the shell.
 */
export function DashboardEyebrow({ date, className }: DashboardEyebrowProps) {
  return (
    <p className={cn(DASHBOARD_EYEBROW_CLASS, className)}>
      <time dateTime={dayKey(date, LONDON_TIME_ZONE)}>{formatMastheadDate(date)}</time>
    </p>
  );
}

/**
 * The masthead date's placeholder while a page loads. It takes the date line's own type, so it is
 * exactly as tall as the date and the title does not move when the date arrives. The date is not
 * drawn here because a loading shell is not rendered per request, and a day frozen into it could
 * be wrong; the bar is date-height, not a guess at the date's width.
 */
export function DashboardEyebrowSkeleton({ className }: { className?: string }) {
  return (
    <p aria-hidden className={cn(DASHBOARD_EYEBROW_CLASS, className)}>
      <Skeleton className="inline-block h-3 w-36 align-middle" />
    </p>
  );
}
