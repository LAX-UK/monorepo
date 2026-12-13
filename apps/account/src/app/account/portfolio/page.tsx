import { AccountShell } from "@/components/account-shell";
import { AccountPageHeader } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import { PortfolioBodyLoading } from "@/components/loading/portfolio-loadings";
import { PortfolioSections } from "@/components/portfolio-sections";
import { loadAccountSessionOnce } from "@/server/application/load-account-session";
import type { PortfolioSearchParams } from "@/server/domain/portfolio-query";
import { PORTFOLIO_ROUTES } from "@/server/domain/portfolio-routes";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Portfolio" };

/**
 * Your works from every lax product. Read-only: each action opens the product that owns it. The
 * The person is checked first: a signed-out visitor is redirected over HTTP before anything is
 * sent. The products can take seconds to answer, so the title and menu come first and the works
 * stream in behind them; if the person signs out in that gap, the streamed part can only redirect
 * from the client, which can race the first paint.
 */
export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<PortfolioSearchParams>;
}) {
  const [params, session] = await Promise.all([searchParams, loadAccountSessionOnce()]);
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
