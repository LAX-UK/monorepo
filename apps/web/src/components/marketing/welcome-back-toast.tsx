"use client";

import { MarketingQueryToast } from "@/components/marketing/marketing-query-toast";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function WelcomeBackToast() {
  const pathname = usePathname();
  const homeHref = pathname.startsWith("/admin") ? "/admin" : "/bids";
  const homeLabel = pathname.startsWith("/admin") ? "Admin home" : "My bids";

  return (
    <MarketingQueryToast param="welcome" whenValue="back" durationMs={6000}>
      <p className="mb-3 font-body text-sm">You&apos;re signed in. Continue where you left off.</p>
      <ButtonLink href={homeHref} Link={Link} variant="primary" size="sm">
        {homeLabel}
      </ButtonLink>
    </MarketingQueryToast>
  );
}
