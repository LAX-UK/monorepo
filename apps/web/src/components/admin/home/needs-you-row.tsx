import type { HomeAssignedBlock, HomeNeedsYouBlock } from "@/lib/admin/home/home-model";
import { cn } from "@auction/staff-ui";
import type * as React from "react";
import { Assigned, hasAssigned } from "./assigned";
import { NeedsYou } from "./needs-you";
import { WorkSectionRetry } from "./work-sections-retry";

/**
 * Needs you beside Assigned to you (H6, H18). Two equal columns from 1024px, one column below it.
 * Cards size to their content and never stretch to match a neighbour (`items-start`). When Assigned
 * to you has nothing to show, Needs you takes the full width.
 */
export function NeedsYouRowLayout({
  needsYou,
  assigned,
}: {
  needsYou: React.ReactNode;
  /** Absent when there is nothing assigned, and for Read-only. */
  assigned?: React.ReactNode;
}) {
  return (
    <div className={cn("grid items-start gap-6", assigned ? "lg:grid-cols-2" : "grid-cols-1")}>
      {needsYou}
      {assigned}
    </div>
  );
}

/**
 * The two blocks that share the summary read. It waits for the read once, then lays out one or two
 * columns; a failure of the read shows an error in each card, never a blank row.
 */
export async function NeedsYouRowSection({
  needsYou,
  assigned,
  now = new Date(),
}: {
  needsYou: HomeNeedsYouBlock;
  assigned?: HomeAssignedBlock | undefined;
  now?: Date;
}) {
  const load = await needsYou.load();
  const retry = <WorkSectionRetry />;
  return (
    <NeedsYouRowLayout
      needsYou={<NeedsYou load={load} scope={needsYou.scope} retry={retry} />}
      assigned={
        assigned && hasAssigned(load) ? <Assigned load={load} now={now} retry={retry} /> : null
      }
    />
  );
}
