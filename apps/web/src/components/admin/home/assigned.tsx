import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeAssignedBlock } from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import { LinkList, type LinkListItem, Section, formatStaffNumber } from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import type { HomeAssignedDto, HomeSummaryDto } from "@auction/validators";
import type * as React from "react";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import { formatDue } from "./work-sections-shared";

const TITLE = "Assigned to you";

/**
 * Marks the card, so the row it sits in can give Needs you the full width when this card is
 * absent: the layout asks the page, in CSS, whether the marker is there.
 */
export const ASSIGNED_MARKER = "data-home-assigned";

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
 * block is left out and Needs you takes the full width (H18).
 */
export function hasAssigned(load: HomeLoad<HomeSummaryDto>): boolean {
  if (load.status === "forbidden") return false;
  if (load.status === "unavailable") return true;
  return load.data.assigned !== null || load.data.unavailable.includes("assigned");
}

export type AssignedProps = {
  load: HomeLoad<HomeSummaryDto> | "loading";
  now: Date;
  Link?: LinkComponent;
  retry?: React.ReactNode;
};

/**
 * Assigned to you: the kit's link list with the same closing line as Needs you ("All 8 assigned
 * to you", Open Works filtered to Mine). One component draws loading, failed and ready, at one size.
 */
export function Assigned({ load, now, Link = HomePageLink, retry }: AssignedProps) {
  const marker = { [ASSIGNED_MARKER]: "" };
  if (load === "loading") {
    return (
      <div {...marker}>
        <LinkList title={TITLE} items={[]} state="loading" Link={Link} footer={LOADING_FOOTER} />
      </div>
    );
  }
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable" || load.data.unavailable.includes("assigned")) {
    return (
      <div {...marker}>
        <LinkList
          title={TITLE}
          items={[]}
          state="error"
          listName="Works"
          listHref={ADMIN_WORKS_PATH}
          Link={Link}
          footer={LOADING_FOOTER}
          {...(retry ? { retry } : {})}
        />
      </div>
    );
  }
  const assigned = load.data.assigned;
  if (!assigned) return null;
  const items = assignedItems(assigned, now);
  if (items.length === 0) {
    return (
      <div {...marker}>
        <Section title={TITLE}>
          <p className="text-staff-sm text-staff-muted">Nothing is assigned to you.</p>
        </Section>
      </div>
    );
  }
  return (
    <div {...marker}>
      <LinkList
        title={TITLE}
        items={items}
        Link={Link}
        footer={{
          summary: `All ${formatStaffNumber(assigned.total)} assigned to you`,
          actionLabel: "Open Works",
          href: assigned.href,
        }}
      />
    </div>
  );
}

/** Loading and failed bodies are as tall as the list with its closing line. */
const LOADING_FOOTER = { summary: "", actionLabel: "", href: ADMIN_WORKS_PATH } as const;

export function AssignedSkeleton() {
  return <Assigned load="loading" now={new Date()} />;
}

/** The streamed block: the same summary read as Needs you, drawn or left out on its own terms. */
export async function AssignedSection({
  block,
  now = new Date(),
  Link = HomePageLink,
  StateLink = HomeStateLink,
}: {
  block: HomeAssignedBlock;
  now?: Date;
  Link?: LinkComponent;
  StateLink?: LinkComponent;
}) {
  const load = await block.load();
  return (
    <Assigned
      load={load}
      now={now}
      Link={Link}
      retry={<HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />}
    />
  );
}
