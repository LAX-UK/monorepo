import { formatMastheadDate } from "@auction/datetime";
import { cn } from "../lib/utils.js";

export type DashboardEyebrowProps = {
  /**
   * The moment whose London calendar day is shown. Pass a `Date` made on the server (a server
   * component or loader): the line has no time of day and never ticks, and reading the clock
   * during client render would risk a hydration mismatch at midnight.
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
    <p
      className={cn(
        "font-lax text-lax-12 leading-4 font-medium tracking-[0.02em] text-lax-muted",
        "in-data-[lax-density=client]:text-lax-13 in-data-[lax-density=client]:leading-4",
        className,
      )}
    >
      {formatMastheadDate(date)}
    </p>
  );
}
