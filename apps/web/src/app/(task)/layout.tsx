import { TaskRouteHeader } from "@/components/task/task-route-header";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import type { ReactNode } from "react";

/** Minimal chrome for focused tasks (auth, onboarding) — no marketing mega nav or footer. */
export default function TaskLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <TaskRouteHeader auctionsSiteUrl={atgWhiteLabelUrl().href} />
      {children}
    </>
  );
}
