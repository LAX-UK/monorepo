import { FOCUS_RING } from "@/lib/marketing/chrome";
import { LaxLockup } from "@auction/marketing-ui/lax-lockup";
import { LaxMark } from "@auction/marketing-ui/lax-mark";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/**
 * lax bid's header lockup. Below 400px it is Bid's mark alone (the A holds the gavel), 28px; from
 * 400px to 1024px, where the bar is the slim 56px one, Bid's mark with the ".BID" tag; from 1024px
 * the full Bid lockup, 40px tall. The lockup takes its colour
 * from the text: on the page it follows the theme, and in a header that sits over a hero
 * photograph (`data-header-tone="on-dark"` on the header, which carries `group/header`) it is
 * white. The workspace top bar, the task pages and the onboarding pages draw this same lockup. It needs no tone prop, so the server draws it and the phone menu shows the same one.
 */
export function BidHeaderLockup({
  onNavigate,
  href = "/",
  className,
}: {
  onNavigate?: () => void;
  /** Where the lockup goes: the public home by default, the workspace home in the signed-in bar. */
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="lax bid home"
      data-testid="bid-header-lockup"
      className={cn(
        "site-header-logo flex shrink-0 items-center rounded-sm text-logo-ink group-data-[header-tone=on-dark]/header:text-hero-foreground group-data-[header-tone=on-dark]/header:[--color-product-accent:currentColor]",
        FOCUS_RING,
        className,
      )}
      {...(onNavigate ? { onClick: onNavigate } : {})}
    >
      {/* h-7 is LOCKUP_HEIGHTS.phoneMark (28px) and h-10 is LOCKUP_HEIGHTS.desktopBid (40px). */}
      {/* Below 400px Bid's bare mark leaves room for the attention chip; the tag returns from 400px. */}
      <LaxMark mark="bid" className="block h-7 w-auto min-[400px]:hidden" />
      <LaxLockup kind="bid-compact" className="hidden h-7 w-auto min-[400px]:block lg:hidden" />
      <LaxLockup kind="bid" className="hidden h-10 w-auto lg:block" />
    </Link>
  );
}
