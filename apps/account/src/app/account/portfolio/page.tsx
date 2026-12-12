import { AccountShell } from "@/components/account-shell";
import { AccountPageHeader } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import { PortfolioBodyLoading } from "@/components/loading/portfolio-loadings";
import { PortfolioSections } from "@/components/portfolio-sections";
import { loadAccountSession } from "@/server/application/load-account-session";
import type { PortfolioSearchParams } from "@/server/domain/portfolio-query";
import { PORTFOLIO_ROUTES } from "@/server/domain/portfolio-routes";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Portfolio" };

/**
 * Your works from every lax product. Read-only: each action opens the product that owns it. The
 * person is checked first so a sign-out is a real redirect; the products can take seconds to
 * answer, so the title and menu come first and the works stream in behind them.
 */
export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<PortfolioSearchParams>;
}) {
  const [params, session] = await Promise.all([searchParams, loadAccountSession()]);
  if (session.status === "unavailable")
    return <AccountUnavailable retryHref={PORTFOLIO_ROUTES.overview} />;
  if (session.status !== "ok") redirect(`/api/auth/login?returnTo=${PORTFOLIO_ROUTES.overview}`);

  return (
    <AccountShell width="wide">
      <AccountPageHeader
        title="Portfolio"
        description="The works you own, are selling or are paying for across lax."
      />
      <Suspense fallback={<PortfolioBodyLoading />}>
        <PortfolioSections params={params} />
      </Suspense>
    </AccountShell>
  );
}
