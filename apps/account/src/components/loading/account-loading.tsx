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
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import type { ReactNode } from "react";

/** The page's parts, 32px apart, as `main` lays them out. */
const STACK = `flex flex-col ${ACCOUNT_PAGE_GAP}`;

/** The docked tab bar's row on a phone, as `MarketingBottomTabBar` draws it: 56px, plus the safe area. */
const TAB_BAR_HEIGHT = "h-14";
const SAFE_AREA_BOTTOM = "pb-[env(safe-area-inset-bottom,0px)]";

/**
 * The menu as `AccountNav` lays it out: Home alone, then "Your collection" and "Your account" with
 * their entries, then Help alone. A group's label is a 20px line (12px type plus 4px under it) and
 * each entry a 44px row; the labels are bars in the skeleton, so the column is as tall as the real one.
 */
const MENU_SECTIONS = [
  { key: "home", labelled: false, rows: ["home"] },
  { key: "collection", labelled: true, rows: ["portfolio", "money"] },
  { key: "account", labelled: true, rows: ["details", "security", "alerts", "privacy"] },
  { key: "help", labelled: false, rows: ["help"] },
] as const;

/** The product names in the family bar, as widths, and the tabs in the bottom bar with theirs. */
const FAMILY_BAR_WIDTHS = ["w-9", "w-11", "w-9"] as const;
const TAB_LABEL_WIDTHS = ["w-7", "w-11", "w-8", "w-7"] as const;
/** The footer's three columns: the other products, Help and the legal links, and their links. */
const FOOTER_COLUMNS = [
  { key: "products", links: 3 },
  { key: "help", links: 2 },
  { key: "legal", links: 5 },
] as const;

/** A footer placeholder: the footer's text colour, tinted, since the footer surface is not the page's. */
const FOOTER_BAR = "bg-lax-footer-fg/15";

/** `count` numbered keys, for placeholders that have nothing but their position. */
const range = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);

/** The footer as `MarketingFooter` draws it: the logo, a line, the three columns, a line, the copyright. */
function FooterSkeleton() {
  return (
    <div aria-hidden className="w-full bg-lax-footer-bg">
      <div
        className={`mx-auto flex max-w-[var(--container-max,90rem)] flex-col gap-12 py-12 ${MARKETING_PAGE_GUTTER_X}`}
      >
        <div className="flex items-center">
          <Skeleton className={`h-9 w-[127px] ${FOOTER_BAR}`} />
        </div>
        <div className="h-px w-full max-w-[var(--container-inner,86rem)] bg-lax-footer-line" />
        <div className="grid max-w-[var(--container-inner,86rem)] grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2 sm:gap-y-12 md:grid-cols-3">
          {FOOTER_COLUMNS.map((column) => (
            <div
              key={column.key}
              className="border-b border-border-hairline first:border-t sm:border-0 sm:first:border-0"
            >
              <div className="flex min-h-12 items-center justify-between sm:min-h-0">
                <Skeleton className={`my-0.5 h-4 w-24 ${FOOTER_BAR}`} />
                <Skeleton className={`size-4 sm:hidden ${FOOTER_BAR}`} />
              </div>
              <div className="mt-4 hidden flex-col items-start gap-3 sm:flex">
                {range(column.links).map((key) => (
                  <Skeleton key={key} className={`my-1 h-4 w-28 ${FOOTER_BAR}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="h-px w-full max-w-[var(--container-inner,86rem)] bg-lax-footer-line" />
        <div className="flex flex-col">
          <Skeleton className={`my-0.5 h-4 w-full max-w-xl ${FOOTER_BAR}`} />
          <Skeleton className={`my-0.5 h-4 w-2/3 sm:hidden ${FOOTER_BAR}`} />
        </div>
      </div>
    </div>
  );
}

/**
 * The docked tab bar as `MarketingBottomTabBar` draws it: four tabs (Home, Portfolio, Money, More)
 * in a 56px row, each a 24px icon over an 11px label, on the surface with its inset top line.
 * Below 768px only, like the bar; the spacer above it keeps the page's end clear of it.
 */
function TabBarSkeleton() {
  return (
    <>
      <div aria-hidden className={`${TAB_BAR_HEIGHT} ${SAFE_AREA_BOTTOM} box-content md:hidden`} />
      <div
        aria-hidden
        className={`fixed inset-x-0 bottom-0 z-40 bg-surface shadow-[inset_0_1px_0_0_color-mix(in_srgb,var(--color-outline-variant)_40%,transparent)] ${SAFE_AREA_BOTTOM} md:hidden`}
      >
        <div className="grid grid-cols-4">
          {TAB_LABEL_WIDTHS.map((width, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: four placeholders with no identity
              key={index}
              className={`flex ${TAB_BAR_HEIGHT} w-full flex-col items-center justify-center gap-0.5`}
            >
              <span className="flex size-6 items-center justify-center">
                <Skeleton className="size-5 rounded-md" />
              </span>
              <Skeleton className={`h-[11px] ${width}`} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/**
 * The frame around a page, drawn as bars at the size of `AccountFrame`: the family bar, the header
 * row, the menu column, the footer and the tab bar, with `main` where the page will be.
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
          <div className={ACCOUNT_FAMILY_BAR}>
            <div className="flex min-h-9 items-center gap-5">
              {FAMILY_BAR_WIDTHS.map((barWidth, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: three placeholders with no identity
                <Skeleton key={index} className={`h-4 ${barWidth}`} />
              ))}
              <div className="flex items-center border-l border-on-surface-variant/35 pl-5">
                <Skeleton className="h-4 w-16" />
              </div>
            </div>
          </div>
          <div className={`flex ${ACCOUNT_HEADER_HEIGHT} items-center gap-4`}>
            <div className="flex min-h-11 shrink-0 items-center">
              <Skeleton className="h-8 w-[113px] sm:h-10 sm:w-[141px]" />
            </div>
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <span className="flex size-11 items-center justify-center">
                <Skeleton className="size-5 rounded-full" />
              </span>
              <span className="flex size-11 items-center justify-center">
                <Skeleton className="size-9 rounded-full" />
              </span>
              <span className="flex size-11 items-center justify-center lg:hidden">
                <Skeleton className="size-5 rounded-md" />
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className={`${ACCOUNT_CONTAINER} flex flex-1 ${ACCOUNT_BODY_GAP}`}>
        <div aria-hidden className={`hidden ${ACCOUNT_MENU_WIDTH} shrink-0 py-8 lg:block`}>
          <div className="flex flex-col gap-1">
            {MENU_SECTIONS.map((section) => (
              <div key={section.key} className={section.labelled ? "mt-3 first:mt-0" : undefined}>
                {section.labelled ? (
                  <div className="px-3 pb-1">
                    <Skeleton className="my-0.5 h-3 w-24" />
                  </div>
                ) : null}
                <div className="flex flex-col gap-1">
                  {section.rows.map((key) => (
                    <Skeleton key={key} className="h-11 w-full rounded-lax-control" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <main
          id={MAIN_ID}
          tabIndex={-1}
          className={`flex w-full min-w-0 flex-1 flex-col ${ACCOUNT_PAGE_GAP} ${ACCOUNT_BODY_PADDING_Y} ${PAGE_WIDTH[width]}`}
        >
          {children}
        </main>
      </div>
      <FooterSkeleton />
      <TabBarSkeleton />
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
