import {
  ACCOUNT_BODY_GAP,
  ACCOUNT_BODY_PADDING_Y,
  ACCOUNT_CONTAINER,
  ACCOUNT_FAMILY_BAR,
  ACCOUNT_HEADER_HEIGHT,
  ACCOUNT_MENU_WIDTH,
  ACCOUNT_PAGE_GAP,
  PAGE_WIDTH,
  type PageWidth,
} from "@/components/shell/page-layout";
import { MARKETING_PAGE_GUTTER_X } from "@auction/branding";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import type { ReactNode } from "react";

/** The page's parts, 32px apart, as `main` lays them out. */
const STACK = `flex flex-col ${ACCOUNT_PAGE_GAP}`;

/** The docked tab bar's height on a phone, which the frame keeps free at the foot of the page. */
const TAB_BAR_HEIGHT = "h-14";

/** The menu's seven entries, at the height `AccountNav` gives each. */
const MENU_ROWS = ["a", "b", "c", "d", "e", "f", "g"] as const;

/**
 * The frame around a page, drawn as bars at the size of `AccountFrame`: the family bar, the header
 * row, the menu column, the footer and the tab bar's space, with `main` where the page will be.
 * A `loading.tsx` renders without the shell (it lives in each page), so without this the chrome
 * would blank on every navigation and the content would jump by the header's height. The frame is
 * hidden from assistive technology; the status inside `main` is the one thing it announces, and
 * `#main` is there for the skip link.
 */
function AccountFrameSkeleton({ width, children }: { width: PageWidth; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-page-bg">
      <div aria-hidden className="border-b border-border-hairline bg-surface">
        <div className={`${ACCOUNT_CONTAINER} flex flex-col`}>
          <div className={ACCOUNT_FAMILY_BAR} />
          <div className={`flex ${ACCOUNT_HEADER_HEIGHT} items-center gap-4`}>
            <Skeleton className="h-8 w-28 sm:h-10 sm:w-32" />
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <Skeleton className="size-11 rounded-full" />
              <Skeleton className="size-11 rounded-full" />
            </div>
          </div>
        </div>
      </div>
      <div className={`${ACCOUNT_CONTAINER} flex flex-1 ${ACCOUNT_BODY_GAP}`}>
        <div aria-hidden className={`hidden ${ACCOUNT_MENU_WIDTH} shrink-0 py-8 lg:block`}>
          <div className="flex flex-col gap-2">
            {MENU_ROWS.map((key) => (
              <Skeleton key={key} className="h-11 w-full rounded-lax-control" />
            ))}
          </div>
        </div>
        <main
          id="main"
          className={`flex w-full min-w-0 flex-1 flex-col ${ACCOUNT_PAGE_GAP} ${ACCOUNT_BODY_PADDING_Y} ${PAGE_WIDTH[width]}`}
        >
          {children}
        </main>
      </div>
      <div aria-hidden className="w-full bg-lax-footer-bg">
        <div
          className={`mx-auto flex max-w-[var(--container-max,90rem)] flex-col gap-12 py-12 ${MARKETING_PAGE_GUTTER_X}`}
        >
          <Skeleton className="h-9 w-32" />
          <div className="h-px w-full bg-lax-footer-line" />
          <Skeleton className="h-24 w-full max-w-md" />
        </div>
      </div>
      <div aria-hidden className={`${TAB_BAR_HEIGHT} lg:hidden`} />
      <div
        aria-hidden
        className={`fixed inset-x-0 bottom-0 ${TAB_BAR_HEIGHT} border-t border-border-hairline bg-surface lg:hidden`}
      />
    </div>
  );
}

/**
 * A loading screen for a page of lax account: the frame as bars, and in its `main` the kit's one
 * busy status, so a screen reader hears `label` once and none of the bars.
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
    <AccountFrameSkeleton width={width}>
      <PageSkeleton label={label} className="w-full min-w-0">
        <div className={STACK}>{children}</div>
      </PageSkeleton>
    </AccountFrameSkeleton>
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
