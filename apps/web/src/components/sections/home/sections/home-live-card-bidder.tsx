"use client";

import { useEngagedSales } from "@/components/sections/home/home-hang/use-engaged-sales";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Check } from "lucide-react";
import Link from "next/link";

/**
 * The second action of a live card: "Register to bid", or, once the signed-in buyer is known to be
 * registered or bidding in this sale, their line in its place. The page is cached for everyone, so
 * this is read in the browser; until it is known (and for a visitor) the register link shows.
 */
export function HomeLiveCardBidder({
  saleId,
  title,
  registerHref,
  signedIn,
}: { saleId: string; title: string; registerHref: string; signedIn: boolean }) {
  const engaged = useEngagedSales([saleId], signedIn).has(saleId);
  if (engaged) {
    return (
      <p
        data-live-card-bidder=""
        className="m-0 inline-flex items-center gap-1.5 font-body text-lax-13 leading-5 text-on-surface-variant"
      >
        <Check aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
        You’re registered for this sale
      </p>
    );
  }
  return (
    <ButtonLink Link={Link} href={registerHref} variant="secondary">
      Register to bid
      <span className="sr-only"> for {title}</span>
    </ButtonLink>
  );
}
