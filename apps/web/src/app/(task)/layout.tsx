import { BidClientLockup } from "@/components/layout/bid-client-lockup";
import { BidCompactFooter } from "@/components/layout/bid-compact-footer";
import { TaskRouteHeader } from "@/components/task/task-route-header";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { LaxDensityProvider } from "@auction/ui/lax/density";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import type { ReactNode } from "react";

/**
 * Minimal chrome for focused tasks (auth, onboarding) — no marketing mega nav or full footer; the compact footer ends the page. These
 * pages are read by clients, so every kit control inside draws at the client density (14px label,
 * 44px targets on a phone). `contents` keeps the wrapper out of the page layout.
 */
export default function TaskLayout({ children }: { children: ReactNode }) {
  return (
    <LaxDensityProvider density="client">
      <div className="contents" {...laxDensityAttributes("client")}>
        <TaskRouteHeader auctionsSiteUrl={atgWhiteLabelUrl().href} lockup={<BidClientLockup />} />
        {children}
        <div className="mx-auto w-full max-w-[var(--auth-column,528px)] px-6">
          <BidCompactFooter />
        </div>
      </div>
    </LaxDensityProvider>
  );
}
