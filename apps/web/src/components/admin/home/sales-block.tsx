import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeSalesBlock } from "@/lib/admin/home/home-model";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import { ADMIN_HOME_PATH } from "@/lib/navigation/admin-path";
import {
  ProgressList,
  ProgressListRow,
  Skeleton,
  StaffButtonLink,
  type StaffLinkComponent,
} from "@auction/staff-ui";
import { SegmentedLinks } from "@auction/ui/lax/tabs";
import NextLink from "next/link";
import type * as React from "react";
import {
  ALL_DEPARTMENTS,
  ALL_SALES_HREF,
  NEW_SALE_HREF,
  departmentSegments,
  orderSales,
  toSaleRow,
} from "./sales-block-model";
import { WorkSectionRetry } from "./work-sections-retry";
import { WORK_SECTION_LIMITS } from "./work-sections-shared";

const TITLE = "Sales";

/** The query key of the Sales department filter. It is separate from the band's `dept`. */
export const SALES_DEPARTMENT_PARAM = "salesDept";

/** The link a department choice is: Home with the choice in the URL, nothing else moved. */
export function salesDepartmentHref(slug: string): string {
  return slug === ALL_DEPARTMENTS
    ? ADMIN_HOME_PATH
    : `${ADMIN_HOME_PATH}?${SALES_DEPARTMENT_PARAM}=${encodeURIComponent(slug)}`;
}

export type SalesBlockProps = {
  load: HomeLoad<readonly AdminSaleReadinessRow[]> | "loading";
  now: Date;
  /** The department filter's current choice: a slug, or "all". */
  department?: string;
  /** Whether the viewer may create sales: the empty copy and "New sale" follow it. */
  canCreateSale: boolean;
  Link?: StaffLinkComponent;
  retry?: React.ReactNode;
};

function SalesFooter({ Link }: { Link: StaffLinkComponent }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-staff-line-subtle px-4 py-2 text-staff-sm">
      <span className="min-w-0 text-staff-muted">Live and coming up</span>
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
 * five, live first, each with its department, publish progress and blockers, opening the sale. The
 * department filter is the kit's segmented control with counts; "New sale" is for people who may
 * create sales. Empty copy follows the permission; a failed read keeps the list's height.
 */
export function SalesBlock({
  load,
  now,
  department = ALL_DEPARTMENTS,
  canCreateSale,
  Link = NextLink as unknown as StaffLinkComponent,
  retry,
}: SalesBlockProps) {
  // While loading or failed, the toolbar's place (department filter and New sale) is kept.
  const toolbarPlace = <Skeleton aria-hidden className="h-8 w-full max-w-sm" />;
  if (load === "loading") {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        {toolbarPlace}
        <ProgressList title={TITLE} state="loading" />
      </div>
    );
  }
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable") {
    return (
      <div className="flex flex-col gap-3">
        {toolbarPlace}
        <ProgressList
          title={TITLE}
          state="error"
          listName="sales list"
          listHref={ALL_SALES_HREF}
          Link={Link}
          {...(retry ? { retry } : {})}
        />
      </div>
    );
  }
  const ordered = orderSales(load.data).slice(0, WORK_SECTION_LIMITS.sales);
  const segments = departmentSegments(ordered);
  const active = segments.some((segment) => segment.slug === department)
    ? department
    : ALL_DEPARTMENTS;
  const shown = ordered.filter((row) => active === ALL_DEPARTMENTS || row.department === active);
  const showFilter = segments.length > 2;
  return (
    <div className="flex flex-col gap-3">
      {showFilter || canCreateSale ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {showFilter ? (
            <div className="w-full min-w-0 sm:w-auto sm:max-w-full">
              <SegmentedLinks
                label="Department"
                Link={Link}
                activeId={active}
                scroll={false}
                size="sm"
                className="relative w-full min-w-0"
                items={segments.map((segment) => ({
                  id: segment.slug,
                  label: segment.label,
                  href: salesDepartmentHref(segment.slug),
                  count: segment.count,
                  countLabel: "sales",
                }))}
              />
            </div>
          ) : (
            <span />
          )}
          {canCreateSale ? (
            <StaffButtonLink href={NEW_SALE_HREF} variant="primary" size="sm" Link={Link}>
              New sale
            </StaffButtonLink>
          ) : null}
        </div>
      ) : null}
      <ProgressList
        title={TITLE}
        Link={Link}
        canCreate={canCreateSale}
        createHref={NEW_SALE_HREF}
        footer={shown.length > 0 ? <SalesFooter Link={Link} /> : undefined}
      >
        {shown.map((row) => (
          <ProgressListRow key={row.saleId} Link={Link} {...toSaleRow(row, now)} />
        ))}
      </ProgressList>
    </div>
  );
}

export function SalesBlockSkeleton() {
  return <SalesBlock load="loading" now={new Date()} canCreateSale={false} />;
}

/** The streamed block: the sales read, which also feeds the live strip. */
export async function SalesBlockSection({
  block,
  canCreateSale,
  department,
  now = new Date(),
}: {
  block: HomeSalesBlock;
  canCreateSale: boolean;
  department?: string;
  now?: Date;
}) {
  const load = await block.load();
  return (
    <SalesBlock
      load={load}
      now={now}
      canCreateSale={canCreateSale}
      {...(department ? { department } : {})}
      retry={<WorkSectionRetry />}
    />
  );
}
