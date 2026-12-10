import { AccountShell } from "@/components/account-shell";
import { SellingPageHeader, openSellingPage } from "@/components/selling/selling-page";
import { SellingLoadError } from "@/components/selling/selling-parts";
import { salesStatementCsvHref } from "@/server/domain/selling/selling-routes";
import { parseSalesPeriod } from "@/server/domain/selling/selling-sales.vm";
import { productPageTitle } from "@auction/branding";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: productPageTitle("account", "Statement unavailable") };

/**
 * Where a sales statement download that failed lands: inside Selling, with its header and tabs,
 * so there is a way on. Nothing has changed; "Try again" asks for the same file.
 */
export default async function SalesStatementUnavailablePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [opened, params] = await Promise.all([openSellingPage("sales"), searchParams]);
  if ("instead" in opened) return opened.instead;
  const period = parseSalesPeriod(params.period);
  return (
    <AccountShell width="wide">
      <SellingPageHeader
        ready={opened.ready}
        tool="sales"
        title="Sales"
        description="Each edition you sold, the lax fees, what you're paid and when."
      />
      <SellingLoadError
        title="We couldn't prepare your sales statement"
        description="Nothing has changed. Try again in a moment."
        retryHref={salesStatementCsvHref(period)}
      />
    </AccountShell>
  );
}
