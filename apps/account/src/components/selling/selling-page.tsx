import { AccountPageHeader } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import type { ProductHrefs } from "@/components/product-name";
import { type SellingPageContext, loadSellingPage } from "@/server/application/load-selling";
import { getLaxAccountContainer } from "@/server/container";
import type { SellingTool } from "@/server/domain/selling/selling-access";
import { artistApplyHref } from "@/server/domain/selling/selling-application.vm";
import { SELLING_ROUTES, buildSellingTabs } from "@/server/domain/selling/selling-routes";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SellingNoAccess } from "./selling-no-access";
import { SellingTabs } from "./selling-parts";

type Ready = Extract<SellingPageContext, { status: "ok" }>;

/**
 * Opens a Selling page for the signed-in person. Someone signed out is sent to sign in and back,
 * before anything streams, so the redirect is a real one. Otherwise the page gets either the
 * person's context or what to show `instead`: the no-access state for someone who definitely
 * holds no role for the page (for the application page, its "No application yet" state), or the shared notice when the session store is down.
 */
export async function openSellingPage(
  tool: SellingTool,
): Promise<{ ready: Ready } | { instead: ReactNode }> {
  const context = await loadSellingPage(tool);
  switch (context.status) {
    case "ok":
      return { ready: context };
    case "unavailable":
      return { instead: <AccountUnavailable retryHref={SELLING_ROUTES[tool]} /> };
    case "unsigned":
      return redirect(`/api/auth/login?returnTo=${encodeURIComponent(SELLING_ROUTES[tool])}`);
    case "forbidden":
      return {
        instead: (
          <SellingNoAccess
            tool={tool}
            applyHref={
              tool === "application"
                ? artistApplyHref(getLaxAccountContainer().config.laxArtPublicUrl)
                : null
            }
          />
        ),
      };
  }
}

/** The Selling page title, its line and the tabs to the person's other seller tools. */
export function SellingPageHeader({
  ready,
  tool,
  title,
  description,
  productHrefs,
}: {
  ready: Ready;
  tool: SellingTool;
  title: ReactNode;
  description: string;
  /** Where each product lives; with it, the first mention of a product in the description links. */
  productHrefs?: ProductHrefs;
}) {
  return (
    <div className="flex flex-col gap-6">
      <AccountPageHeader
        title={title}
        description={description}
        {...(productHrefs ? { productHrefs } : {})}
      />
      <SellingTabs tabs={buildSellingTabs(ready.access, tool)} />
    </div>
  );
}
