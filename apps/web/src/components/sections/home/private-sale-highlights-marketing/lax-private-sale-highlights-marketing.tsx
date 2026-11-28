import { MarketingEmptyState } from "@/components/marketing/marketing-empty-state";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { Button, cn } from "@auction/ui";
import Link from "next/link";

/**
 * The home "Private sale highlights" band. Private sales are arranged on enquiry, and there is no
 * private-sale listing to show, so it always invites a conversation; auction lots never appear here.
 */
export function LaxPrivateSaleHighlightsMarketing() {
  return (
    <section
      aria-label="Private sale highlights"
      className={cn(MARKETING_PAGE_SHELL, "pb-0 pt-[var(--section-spacing-tight)]")}
    >
      <MarketingEmptyState
        variant="marketing"
        title="Private sale highlights"
        description="Acquire exceptional works outside the auction calendar. Contact us to learn more."
        action={
          <Button variant="outline" asChild>
            <Link href="/contact#message">Contact us</Link>
          </Button>
        }
      />
    </section>
  );
}
