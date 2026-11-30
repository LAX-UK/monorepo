"use client";

import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { useAccountHomeLink } from "@/components/layout/account-switcher/use-account-home-link";
import { NOT_FOUND_COPY } from "@/components/not-found/not-found-copy";
import { MarketingNotFound } from "@auction/marketing-ui/marketing-not-found";
import Link from "next/link";

/**
 * The 404 for the client area: the family not-found page, led by the way back to the first page
 * of the account in use (Home inside an organisation, My bids for a personal account).
 */
export function DashboardNotFound() {
  const copy = NOT_FOUND_COPY.account;
  const home = useAccountHomeLink();
  return (
    <DashboardPage>
      <MarketingNotFound
        Link={Link}
        illustration={copy.illustration}
        title={copy.title}
        description={copy.description}
        links={[{ href: home.href, label: home.label }, ...copy.links]}
      />
    </DashboardPage>
  );
}
