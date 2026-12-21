import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeAssignedBlock } from "@/lib/admin/home/home-model";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import {
  HomePieceError,
  LinkList,
  type LinkListItem,
  Section,
  Skeleton,
  type StaffLinkComponent,
  formatStaffNumber,
} from "@auction/staff-ui";
import type { HomeAssignedDto, HomeSummaryDto } from "@auction/validators";
import NextLink from "next/link";
import type * as React from "react";
import { WorkSectionRetry } from "./work-sections-retry";
import { formatDue } from "./work-sections-shared";

const TITLE = "Assigned to you";

/** Three rows of 56px (a name and a line under it): the card keeps this size while it loads or fails. */
const BODY_HEIGHT = "min-h-42";

/**
 * Your most pressing Works items by due time, top three (H18): the task, what it is about and when
 * it is due, each opening the task. Overdue reads in words ("Overdue since Sat"), not colour.
 */
export function assignedItems(assigned: HomeAssignedDto, now: Date): LinkListItem[] {
  return assigned.items.map((item) => ({
    id: item.id,
    label: item.title,
    description: [item.subtitle, formatDue(item.dueAt, now, item.overdue)]
      .filter((part): part is string => Boolean(part))
      .join(" · "),
    href: item.href,
  }));
}

/**
 * Whether Assigned to you has anything to draw. When nothing is assigned (and for Read-only) the
 * block is left out and Needs you takes the full width (H18), so the row asks this before it lays
 * out two columns.
 */
export function hasAssigned(load: HomeLoad<HomeSummaryDto>): boolean {
  if (load.status === "forbidden") return false;
  if (load.status === "unavailable") return true;
  return load.data.assigned !== null || load.data.unavailable.includes("assigned");
}

export type AssignedProps = {
  load: HomeLoad<HomeSummaryDto> | "loading";
  now: Date;
  Link?: StaffLinkComponent;
  retry?: React.ReactNode;
};

/** Assigned to you: the kit's link list with "All 8" to Works filtered to Mine. */
export function Assigned({
  load,
  now,
  Link = NextLink as unknown as StaffLinkComponent,
  retry,
}: AssignedProps) {
  if (load === "loading") {
    return (
      <div aria-busy="true">
        <Section title={TITLE} bodyClassName="p-0">
          <ul aria-hidden className={`divide-y divide-staff-line-subtle ${BODY_HEIGHT}`}>
            {Array.from({ length: 3 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
              <li key={index} className="flex min-h-14 flex-col justify-center gap-1.5 px-4 py-2.5">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-32" />
              </li>
            ))}
          </ul>
        </Section>
      </div>
    );
  }
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable" || load.data.unavailable.includes("assigned")) {
    return (
      <Section title={TITLE} bodyClassName="p-0">
        <HomePieceError
          title={TITLE}
          listName="Works"
          listHref={ADMIN_WORKS_PATH}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName={BODY_HEIGHT}
        />
      </Section>
    );
  }
  const assigned = load.data.assigned;
  if (!assigned) return null;
  const items = assignedItems(assigned, now);
  if (items.length === 0) {
    return (
      <Section title={TITLE}>
        <p className="text-staff-sm text-staff-muted">Nothing is assigned to you.</p>
      </Section>
    );
  }
  return (
    <LinkList
      title={TITLE}
      description={
        <Link
          href={assigned.href}
          className="staff-focus rounded-staff-xs font-medium text-staff-fg underline"
        >
          All {formatStaffNumber(assigned.total)}
        </Link>
      }
      items={items}
      Link={Link}
    />
  );
}

export function AssignedSkeleton() {
  return <Assigned load="loading" now={new Date()} />;
}

/** The streamed block: the same summary read as Needs you, drawn or left out on its own terms. */
export async function AssignedSection({
  block,
  now = new Date(),
}: {
  block: HomeAssignedBlock;
  now?: Date;
}) {
  const load = await block.load();
  return <Assigned load={load} now={now} retry={<WorkSectionRetry />} />;
}
