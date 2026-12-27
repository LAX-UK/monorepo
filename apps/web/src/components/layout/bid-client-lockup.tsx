import { FOCUS_RING } from "@/lib/marketing/chrome";
import { LaxLockup } from "@auction/marketing-ui/lax-lockup";
import { LaxMark } from "@auction/marketing-ui/lax-mark";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/**
 * The lax bid lockup on the pages a signed-in or signing-in client sees: the workspace top bar, the
 * task pages and the onboarding pages. It draws the same artwork as the public `BidClientLockup`
 * at the same sizes (Bid's bare mark below 400px, the mark with ".BID" from 400px, the full lockup
 * from 1024px at 40px) and carries the same label, but takes a destination: the workspace goes
 * home to `/home`, the other pages to the public home.
 *
 * Client components receive it as a slot (`lockup`) from a server page or layout, so the artwork
 * stays out of the page script. It is its own component, not a prop on the public one, so the public header's script (on the
 * Home, Sale and Lot routes) does not carry these pages' options.
 */
export function BidClientLockup({
  href = "/",
  size = "header",
}: {
  href?: string;
  /**
   * "header" (the default) draws the full lockup at 40px from 1024px, as in the 72px public header.
   * "bar" draws it at 28px (`LOCKUP_HEIGHTS.phoneMark`, the named size that fits) for the 48px
   * workspace top bar, which leaves 10px clear above and below.
   */
  size?: "header" | "bar";
}) {
  return (
    <Link
      href={href}
      aria-label="lax bid home"
      data-testid="bid-client-lockup"
      className={cn("flex shrink-0 items-center rounded-sm text-logo-ink", FOCUS_RING)}
    >
      {/* h-7 is LOCKUP_HEIGHTS.phoneMark (28px) and h-10 is LOCKUP_HEIGHTS.desktopBid (40px). */}
      <LaxMark mark="bid" className="block h-7 w-auto min-[400px]:hidden" />
      <LaxLockup kind="bid-compact" className="hidden h-7 w-auto min-[400px]:block lg:hidden" />
      <LaxLockup
        kind="bid"
        className={cn("hidden", size === "bar" ? "h-7" : "h-10", "w-auto lg:block")}
      />
    </Link>
  );
}
