import { ACCOUNT_CONTAINER, PAGE_WIDTH, type PageWidth } from "@/components/shell/page-layout";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import type { ReactNode } from "react";

/** The page's parts, 32px apart, as `main` lays them out. */
const STACK = "flex flex-col gap-8";

/**
 * A loading screen for a page of lax account. It sits where the page's `main` will sit: the same
 * gutters and column width, so the bars are where the title and sections arrive. It is the kit's
 * one busy status, so a screen reader hears `label` once and none of the bars.
 */
export function AccountPageLoading({
  label,
  width = "narrow",
  children,
}: {
  /** Names what is loading ("Loading security"). */
  label: string;
  width?: PageWidth;
  children: ReactNode;
}) {
  return (
    <div className={`${ACCOUNT_CONTAINER} flex gap-10 py-8 sm:py-10 lg:gap-14`}>
      {/* The left menu's column, so the page does not slide sideways when the menu arrives. */}
      <div aria-hidden className="hidden w-60 shrink-0 lg:block" />
      <PageSkeleton label={label} className={`w-full min-w-0 flex-1 ${PAGE_WIDTH[width]}`}>
        <div className={STACK}>{children}</div>
      </PageSkeleton>
    </div>
  );
}

/** The same status for a part of a page that loads on its own, behind a `Suspense` boundary. */
export function SectionLoading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <PageSkeleton label={label}>
      <div className={STACK}>{children}</div>
    </PageSkeleton>
  );
}
