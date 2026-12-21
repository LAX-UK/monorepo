import type {
  HomeQueueAges,
  IAdminHomeQueueAgesReader,
  IStaffDepartmentReader,
} from "@auction/persistence/interfaces";
import { type StaffRoles, type UserRole, userHasAccessTo } from "@auction/types";
import {
  HOME_ASSIGNED_ROWS,
  type HomeAssignedDto,
  type HomeQueueDto,
  type HomeQueueId,
  type HomeQueueTone,
  type HomeSummaryDto,
  type HomeSummarySection,
  compareHomeQueues,
} from "@auction/validators";
import type { IAdminWorkItemsQueryService } from "../../interfaces/admin-routes/admin-operations-routes.js";
import { type IHomeQueueCounters, loadHomeQueueCounts } from "./home-queue-counters.js";
import { type CountedQueue, queueAging, queueTone } from "./home-queue-tone.js";
import { HOME_QUEUES, type HomeQueueDefinition } from "./home-queues.js";

/** Works filtered to Mine: where "All 8" goes. */
export const HOME_ASSIGNED_HREF = "/admin/works?assignment=mine";

export type AdminHomeSummaryDeps = {
  counters: IHomeQueueCounters;
  ages: IAdminHomeQueueAgesReader;
  /** The one count of assigned work, shared with the menu's Works badge. */
  workItems: Pick<IAdminWorkItemsQueryService, "assignedTo">;
  departments: IStaffDepartmentReader;
  now?: () => Date;
};

export type HomeSummaryViewer = {
  userId: string;
  role: UserRole;
  staffRoles: StaffRoles;
};

/** Read-only staff see the house marked View only and get nothing to act on (H23). */
export function isViewOnly(staffRoles: StaffRoles): boolean {
  return staffRoles.length > 0 && staffRoles.every((r) => r === "read_only");
}

/**
 * One queue as the page draws it, or null when it is empty or could not be counted. `tone` is the
 * one the menu was told when the counter is the menu's own, so the two cannot differ.
 */
export function buildHomeQueue(
  def: HomeQueueDefinition,
  counted: CountedQueue | null,
  ages: HomeQueueAges,
  now: Date,
  tone?: HomeQueueTone,
): HomeQueueDto | null {
  if (!counted || counted.count <= 0) return null;
  const { age, oldestAgeMinutes, pastDeadline } = queueAging(def, counted, ages, now);
  return {
    id: def.id,
    label: def.label,
    count: counted.count,
    href: def.href,
    ...(age?.oldestAt ? { oldestAt: age.oldestAt.toISOString() } : {}),
    ...(oldestAgeMinutes !== undefined ? { oldestAgeMinutes } : {}),
    ...(age?.dueAt ? { dueAt: age.dueAt.toISOString() } : {}),
    tone: tone ?? queueTone(def, counted, ages, now),
    legal: def.legalDeadline === true && pastDeadline > 0,
  };
}

/**
 * `GET /admin/home/summary`: Needs you (every queue with work in it, most urgent first, counted
 * by the menu badges' own counters) and Assigned to you. The sections fail on their own: one that
 * cannot be read is named in `unavailable` and its figures are absent, not zero.
 */
export class AdminHomeSummaryService {
  private readonly now: () => Date;

  constructor(private readonly deps: AdminHomeSummaryDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async getSummary(viewer: HomeSummaryViewer): Promise<HomeSummaryDto> {
    const now = this.now();
    const viewOnly = isViewOnly(viewer.staffRoles);
    const [queues, assigned, department] = await Promise.all([
      this.queues(viewer, now),
      viewOnly ? Promise.resolve({ value: null }) : this.assigned(viewer, now),
      this.deps.departments.getDepartment(viewer.userId).catch(() => null),
    ]);
    const unavailable: HomeSummarySection[] = [];
    // Only the whole section failing replaces the block; a single failed counter shows a dash on its row.
    if (queues.failed) unavailable.push("queues");
    if ("failed" in assigned && assigned.failed) unavailable.push("assigned");
    return {
      generatedAt: now.toISOString(),
      viewer: { viewOnly, department },
      queues: queues.items,
      queueTotal: queues.items.reduce((sum, q) => sum + q.count, 0),
      assigned: assigned.value,
      liveSales: queues.liveSales,
      unavailable,
      unavailableQueues: queues.unavailableQueues,
    };
  }

  private async queues(viewer: HomeSummaryViewer, now: Date) {
    const visible = HOME_QUEUES.filter((def) =>
      userHasAccessTo(viewer.role, viewer.staffRoles, def.requires),
    );
    const sources = new Set(visible.map((d) => d.source.from));
    // A person who sees no queue still learns how many sales are live, from the same counters.
    sources.add("nav");
    const wantsAges = visible.some((d) => d.age !== undefined);
    const [reader, ages] = await Promise.all([
      loadHomeQueueCounts(this.deps.counters, sources, viewer),
      wantsAges ? this.readAges(now) : Promise.resolve<HomeQueueAges>({}),
    ]);
    const unavailableQueues: HomeQueueId[] = [];
    const items: HomeQueueDto[] = [];
    for (const def of visible) {
      const counted = reader.read(def.source);
      if (counted === null) {
        unavailableQueues.push(def.id);
        continue;
      }
      const tone = def.source.from === "nav" ? reader.navTone(def.id) : undefined;
      const queue = buildHomeQueue(def, counted, ages, now, tone);
      if (queue) items.push(queue);
    }
    items.sort(compareHomeQueues);
    return {
      items,
      liveSales: reader.liveSales ?? 0,
      failed: reader.navFailed && visible.some((d) => d.source.from === "nav"),
      unavailableQueues,
    };
  }

  /** Ages only colour and order rows; without them the counts are still true, just neutral. */
  private async readAges(now: Date): Promise<HomeQueueAges> {
    try {
      return await this.deps.ages.readQueueAges(now);
    } catch {
      return {};
    }
  }

  private async assigned(
    viewer: HomeSummaryViewer,
    now: Date,
  ): Promise<{ value: HomeAssignedDto | null; failed?: true }> {
    try {
      // The total and the overdue count are over the whole set, by the same function as the menu.
      const { total, overdue, items } = await this.deps.workItems.assignedTo(
        viewer,
        HOME_ASSIGNED_ROWS,
      );
      if (total === 0) return { value: null };
      const isOverdue = (dueAt: string | null) =>
        dueAt !== null && Date.parse(dueAt) < now.getTime();
      return {
        value: {
          total,
          overdue,
          items: items.slice(0, HOME_ASSIGNED_ROWS).map((i) => ({
            id: i.id,
            title: i.title,
            subtitle: i.subtitle,
            href: i.href,
            dueAt: i.dueAt,
            overdue: isOverdue(i.dueAt),
          })),
          href: HOME_ASSIGNED_HREF,
        },
      };
    } catch {
      return { value: null, failed: true };
    }
  }
}
