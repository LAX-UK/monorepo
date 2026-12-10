import { AccountShell } from "@/components/account-shell";
import { productPageTitle } from "@auction/branding";
import { MarketingNotFound } from "@auction/marketing-ui";
import { ButtonLink } from "@auction/ui/lax";
import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = { title: productPageTitle("account", "Page not found") };

export default async function NotFound() {
  // The shell reads the session and the configured product links, so this page renders per
  // request; a not-found page cannot use `dynamic = "force-dynamic"` like the other pages.
  await connection();
  return (
    <AccountShell>
      <MarketingNotFound
        illustration="ticket"
        title="We can’t find that page"
        description="The link may be mistyped, or the page may have moved. Your account settings are one click away."
        links={[]}
        actions={
          <ButtonLink href="/account" variant="primary" size="lg">
            Go to my account
          </ButtonLink>
        }
      />
    </AccountShell>
  );
}
