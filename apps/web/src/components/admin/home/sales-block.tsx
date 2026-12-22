import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeSalesBlock } from "@/lib/admin/home/home-model";
import type { HomeSalesData } from "@/lib/admin/home/home-sales-data";
import { type HomeUrlState, buildHomeHref } from "@/lib/admin/home/home-url-state";
import { ProgressList, ProgressListRow, Skeleton, StaffButtonLink } from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import { SegmentedLinks } from "@auction/ui/lax/tabs";
import type * as React from "react";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import {
  ALL_DEPARTMENTS,
  ALL_SALES_HREF,
  NEW_SALE_HREF,
  departmentSegments,
  orderSales,
  toSaleRow,
} from "./sales-block-model";

const TITLE = "Sales";
const DESCRIPTION = "Live and coming up";

export type SalesBlockProps = {
  load: HomeLoad<HomeSalesData> | "loading";
  /** The URL's state: the department filter's links change `salesDept` and keep the rest. */
  state: HomeUrlState;
  now: Date;
  /** The most rows drawn: the block's own (`block.rows`). */
  rows: number;
  /** Whether the viewer may create sales: the empty copy and "New sale" follow it. */
  canCreate: boolean;
  /** For rows that open another page. */
  Link?: LinkComponent;
  /** For a change that stays on Home: a department, or Try again. */
  StateLink?: LinkComponent;
  retry?: React.ReactNode;
};

function NewSaleButton({ Link }: { Link: LinkComponent }) {
  return (
    <StaffButtonLink href={NEW_SALE_HREF} variant="primary" size="sm" Link={Link}>
      New sale
    </StaffButtonLink>
  );
}

function AllSalesFooter({
  Link,
  shown,
  total,
}: {
  Link: LinkComponent;
  shown: number;
  total: number;
}) {
  // Only when the list is cut short: the filter's count and the rows drawn must reconcile.
  const truncated = total > shown;
  return (
    <div
      className={`flex min-h-11 items-center gap-3 border-t border-staff-line-subtle px-4 py-2 text-staff-sm ${truncated ? "justify-between" : "justify-end"}`}
    >
      {truncated ? (
        <span className="min-w-0 text-staff-muted">
          Showing {shown} of {total}
        </span>
      ) : null}
      <Link
        href={ALL_SALES_HREF}
        className="staff-focus -mx-2 inline-flex min-h-11 shrink-0 items-center rounded-staff-xs px-2 font-medium text-staff-fg hover:underline"
      >
        All sales
      </Link>
    </div>
  );
}

/**
 * Sales: live and coming up, by department (H20). The kit's ProgressList of ProgressListRows, up to
 * `rows`, live first, each with its department, publish progress and blockers, opening the sale.
 * The department filter is the kit's segmented control, with the API's counts over every sale and
 * the choice in the URL; "New sale" is for people who may create sales. Both sit in the card's own
 * toolbar. When the list is cut at `rows`, the footer says "Showing 5 of 9" for the department in
 * view. The empty copy follows the permission, a loading card reserves the toolbar only for a
 * viewer who will get it, and a failed read keeps the list's height.
 */
export function SalesBlock({
  load,
  state,
  now,
  rows,
  canCreate,
  Link = HomePageLink,
  StateLink = HomeStateLink,
  retry,
}: SalesBlockProps) {
  if (load === "loading") {
    return (
      <ProgressList
        title={TITLE}
        description={DESCRIPTION}
        state="loading"
        toolbar={
          canCreate ? (
            <>
              <span />
              <div aria-hidden>
                <Skeleton className="h-8 w-24" />
              </div>
            </>
          ) : undefined
        }
      />
    );
  }
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable") {
    return (
      <ProgressList
        title={TITLE}
        description={DESCRIPTION}
        state="error"
        listName="sales list"
        listHref={ALL_SALES_HREF}
        Link={Link}
        {...(canCreate
          ? {
              toolbar: (
                <>
                  <span />
                  <NewSaleButton Link={Link} />
                </>
              ),
            }
          : {})}
        {...(retry ? { retry } : {})}
      />
    );
  }
  const { data } = load;
  const ordered = orderSales(data.rows).slice(0, rows);
  const segments = departmentSegments(data);
  const active = segments.some((segment) => segment.slug === state.salesDept)
    ? state.salesDept
    : ALL_DEPARTMENTS;
  const showFilter = segments.length > 2;
  // The empty state already offers "Create your first sale": a second New sale beside it is noise.
  const empty = ordered.length === 0;
  const showNewSale = canCreate && !empty;
  // The filter's count for the department in view: what "Showing N of M" is measured against.
  const total = segments.find((segment) => segment.slug === active)?.count ?? data.total;
  const toolbar =
    showFilter || showNewSale ? (
      <>
        {showFilter ? (
          <div className="w-full min-w-0 sm:w-auto sm:max-w-full">
            <SegmentedLinks
              label="Department"
              Link={StateLink}
              activeId={active}
              size="sm"
              className="relative w-full min-w-0"
              items={segments.map((segment) => ({
                id: segment.slug,
                label: segment.label,
                href: buildHomeHref({ ...state, salesDept: segment.slug }),
                count: segment.count,
                countLabel: "sales",
              }))}
            />
          </div>
        ) : (
          <span />
        )}
        {showNewSale ? <NewSaleButton Link={Link} /> : null}
      </>
    ) : undefined;
  return (
    <ProgressList
      title={TITLE}
      description={DESCRIPTION}
      Link={Link}
      canCreate={canCreate}
      createHref={NEW_SALE_HREF}
      {...(toolbar ? { toolbar } : {})}
      footer={
        empty ? undefined : <AllSalesFooter Link={Link} shown={ordered.length} total={total} />
      }
    >
      {ordered.map((row) => (
        <ProgressListRow key={row.saleId} Link={Link} {...toSaleRow(row, now)} />
      ))}
    </ProgressList>
  );
}

/** What the page shows while the Sales read is on its way: the card at its final size. */
export function SalesBlockSkeleton({
  block,
  now = new Date(),
}: {
  block: Pick<HomeSalesBlock, "state" | "rows" | "canCreate">;
  now?: Date;
}) {
  return (
    <SalesBlock
      load="loading"
      state={block.state}
      now={now}
      rows={block.rows}
      canCreate={block.canCreate}
    />
  );
}

/** The streamed block: the sales read of the chosen department, which fails on its own (H24). */
export async function SalesBlockSection({
  block,
  now = new Date(),
  Link = HomePageLink,
  StateLink = HomeStateLink,
}: {
  block: HomeSalesBlock;
  now?: Date;
  Link?: LinkComponent;
  StateLink?: LinkComponent;
}) {
  const load = await block.load();
  return (
    <SalesBlock
      load={load}
      state={block.state}
      now={now}
      rows={block.rows}
      canCreate={block.canCreate}
      Link={Link}
      StateLink={StateLink}
      retry={<HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />}
    />
  );
}
