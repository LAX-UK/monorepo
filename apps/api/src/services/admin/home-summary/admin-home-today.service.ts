import type { IAdminHomeTodayReader } from "@auction/persistence/interfaces";
import {
  ADMIN_DASHBOARD_ACCESS,
  COLLECTIONS_READ_ACCESS,
  type CapabilityRequirement,
  FINANCE_ACCESS,
  SALEROOM_ACCESS,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import {
  HOME_METRICS_TIME_ZONE,
  HOME_TODAY_MAX_EVENTS,
  type HomeTodayDto,
  type HomeTodayEventDto,
  type HomeTodayEventType,
} from "@auction/validators";
import { londonDaySpan } from "../home-metrics/home-metrics-window.js";
import { collectionEvents, disputeEvents, saleEvents, sortEvents } from "./home-today-events.js";

/** What a person needs to see each kind of event: the page that event lives on. */
export const HOME_TODAY_EVENT_ACCESS: Record<HomeTodayEventType, CapabilityRequirement> = {
  sale_opens: ADMIN_DASHBOARD_ACCESS,
  first_lot_closes: ADMIN_DASHBOARD_ACCESS,
  sale_closes: ADMIN_DASHBOARD_ACCESS,
  telephone_bidding: SALEROOM_ACCESS,
  collections: COLLECTIONS_READ_ACCESS,
  dispute_due: FINANCE_ACCESS,
};

export type HomeTodayViewer = { role: UserRole; staffRoles: StaffRoles };

export type AdminHomeTodayDeps = {
  reader: IAdminHomeTodayReader;
  /** The department's name for a slug, or null; the one registry stays with the caller. */
  departmentName: (slug: string | null) => string | null;
  now?: () => Date;
};

/**
 * `GET /admin/home/today`: what is scheduled for today in London, as the timeline's events.
 * Each kind of event is read only when the person may see it, and each read fails on its own.
 */
export class AdminHomeTodayService {
  private readonly now: () => Date;

  constructor(private readonly deps: AdminHomeTodayDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async getToday(viewer: HomeTodayViewer): Promise<HomeTodayDto> {
    const now = this.now();
    const { key, range } = londonDaySpan(now);
    const may = (type: HomeTodayEventType) =>
      userHasAccessTo(viewer.role, viewer.staffRoles, HOME_TODAY_EVENT_ACCESS[type]);

    const wantsSales = may("sale_opens") || may("telephone_bidding");
    const [sales, collections, disputes] = await Promise.all([
      wantsSales ? this.deps.reader.sales(range, now) : Promise.resolve([]),
      may("collections") ? this.deps.reader.collections(range) : Promise.resolve([]),
      may("dispute_due") ? this.deps.reader.disputesDue(range) : Promise.resolve([]),
    ]);

    const events: HomeTodayEventDto[] = [
      ...saleEvents(sales, range, this.deps.departmentName),
      ...collectionEvents(collections),
      ...disputeEvents(disputes),
    ].filter((event) => may(event.type));

    const sorted = sortEvents(events);
    return {
      generatedAt: now.toISOString(),
      timeZone: HOME_METRICS_TIME_ZONE,
      date: key,
      events: sorted.slice(0, HOME_TODAY_MAX_EVENTS),
      total: sorted.length,
    };
  }
}
