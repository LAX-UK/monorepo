import { AccountShell } from "@/components/account-shell";
import { SellingListLoading } from "@/components/loading/selling-loadings";
import {
  APPLICATION_PAGE_DESCRIPTION,
  APPLICATION_PAGE_TITLE,
  SellingApplication,
} from "@/components/selling/selling-application";
import { SellingPageHeader, openSellingPage } from "@/components/selling/selling-page";
import { SellingLoadError } from "@/components/selling/selling-parts";
import { loadApplicationSection } from "@/server/application/load-selling-sections";
import { SELLING_ROUTES } from "@/server/domain/selling/selling-routes";
import type { SessionHandle } from "@/server/ports/portfolio-gateway";
import type { Metadata } from "next";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your artist application" };

async function ApplicationSection({ handle }: { handle: SessionHandle }) {
  const loaded = await loadApplicationSection(handle);
  if (loaded.status === "unavailable") {
    return (
      <SellingLoadError
        title="We couldn't load your application"
        retryHref={SELLING_ROUTES.application}
      />
    );
  }
  return <SellingApplication view={loaded.view} />;
}

/** For artists who applied to join the gallery: where the application stands. */
export default async function SellingApplicationPage() {
  const opened = await openSellingPage("application");
  if ("instead" in opened) return opened.instead;
  return (
    <AccountShell width="wide">
      <SellingPageHeader
        ready={opened.ready}
        tool="application"
        title={APPLICATION_PAGE_TITLE}
        description={APPLICATION_PAGE_DESCRIPTION}
      />
      <Suspense
        fallback={<SellingListLoading rows={1} control={false} label="Loading your application" />}
      >
        <ApplicationSection handle={opened.ready.handle} />
      </Suspense>
    </AccountShell>
  );
}
